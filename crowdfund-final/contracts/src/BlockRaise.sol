// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title  BlockRaise
 * @notice All-or-nothing ETH crowdfunding.
 *
 * ── RULES ────────────────────────────────────────────────────────────────────
 *  • Anyone can create a campaign with a title, description, ETH goal, deadline.
 *  • Contributors send ETH before the deadline. Funds are LOCKED until it ends.
 *  • Goal reached by deadline  → campaign = Successful
 *                                creator calls withdraw() → gets 100% of raised ETH
 *  • Goal NOT reached          → anyone calls markFailed() after deadline
 *                                contributors call claimRefund() → full ETH back
 *  • Creator can cancel()  anytime while Active → contributors claim refunds
 *  • No platform fee. No early contributor withdrawal.
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * SECURITY:
 *  • Checks-Effects-Interactions (CEI) pattern on every ETH transfer
 *  • State updated BEFORE external call — reentrancy safe
 *  • Custom errors for cheap, descriptive reverts
 */
contract BlockRaise {

    // ─── Custom Errors ───────────────────────────────────────────────────────
    error NotOwner();
    error NotCreator();
    error CampaignNotFound();
    error ZeroGoal();
    error ZeroContribution();
    error DeadlineInPast();
    error DeadlineTooFar();
    error NotActive();
    error CampaignExpired();
    error DeadlineNotReached();
    error GoalAlreadyReached();
    error GoalNotReached();
    error AlreadyWithdrawn();
    error NothingToRefund();
    error ZeroAddress();
    error TransferFailed();

    // ─── Types ───────────────────────────────────────────────────────────────
    enum Status { Active, Successful, Failed, Cancelled }

    struct Campaign {
        address creator;
        string  title;
        string  description;
        uint256 goal;       // fundraising target in wei
        uint256 deadline;   // unix timestamp — contributions close here
        uint256 raised;     // total ETH contributed so far
        Status  status;
        bool    withdrawn;  // creator already called withdraw()
    }

    // ─── Constants ───────────────────────────────────────────────────────────
    uint256 public constant MAX_DURATION = 365 days;

    // ─── State ───────────────────────────────────────────────────────────────
    address public owner;
    uint256 public campaignCount;

    /// @dev campaignId → Campaign
    mapping(uint256 => Campaign) public campaigns;

    /// @dev campaignId → contributor → amount in wei
    mapping(uint256 => mapping(address => uint256)) public contributions;

    /// @dev campaignId → contributor list (for off-chain enumeration)
    mapping(uint256 => address[]) private _contributors;
    mapping(uint256 => mapping(address => bool)) private _isContributor;

    // ─── Events ──────────────────────────────────────────────────────────────
    event CampaignCreated(
        uint256 indexed id,
        address indexed creator,
        string  title,
        uint256 goal,
        uint256 deadline
    );
    event Contributed(
        uint256 indexed id,
        address indexed contributor,
        uint256 amount,
        uint256 totalRaised
    );
    event CampaignSucceeded(uint256 indexed id, uint256 totalRaised);
    event CampaignFailed(uint256 indexed id, uint256 totalRaised);
    event CampaignCancelled(uint256 indexed id);
    event Withdrawn(uint256 indexed id, address indexed creator, uint256 amount);
    event RefundIssued(uint256 indexed id, address indexed contributor, uint256 amount);

    // ─── Modifiers ───────────────────────────────────────────────────────────
    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier exists(uint256 id) {
        if (campaigns[id].creator == address(0)) revert CampaignNotFound();
        _;
    }

    modifier onlyCreator(uint256 id) {
        if (campaigns[id].creator != msg.sender) revert NotCreator();
        _;
    }

    modifier onlyActive(uint256 id) {
        if (campaigns[id].status != Status.Active) revert NotActive();
        _;
    }

    // ─── Constructor ─────────────────────────────────────────────────────────
    constructor() {
        owner = msg.sender;
    }

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    //  1. CREATE
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

    /**
     * @notice Create a new crowdfunding campaign.
     * @param title       Short name shown in the UI.
     * @param description What you are building / raising for.
     * @param goal        Funding target in wei.
     * @param deadline    Unix timestamp. Must be: now < deadline <= now + 365 days.
     * @return id         Campaign ID (auto-incrementing from 0).
     */
    function createCampaign(
        string calldata title,
        string calldata description,
        uint256 goal,
        uint256 deadline
    ) external returns (uint256 id) {
        if (goal == 0)
            revert ZeroGoal();
        if (deadline <= block.timestamp)
            revert DeadlineInPast();
        if (deadline > block.timestamp + MAX_DURATION)
            revert DeadlineTooFar();

        id = campaignCount++;

        campaigns[id] = Campaign({
            creator:     msg.sender,
            title:       title,
            description: description,
            goal:        goal,
            deadline:    deadline,
            raised:      0,
            status:      Status.Active,
            withdrawn:   false
        });

        emit CampaignCreated(id, msg.sender, title, goal, deadline);
    }

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    //  2. CONTRIBUTE
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

    /**
     * @notice Send ETH to fund a campaign. Funds are locked until the deadline.
     *         Automatically marks the campaign Successful when goal is reached.
     * @param id Campaign to fund.
     */
    function contribute(uint256 id)
        external
        payable
        exists(id)
        onlyActive(id)
    {
        if (msg.value == 0)
            revert ZeroContribution();
        if (block.timestamp >= campaigns[id].deadline)
            revert CampaignExpired();

        Campaign storage c = campaigns[id];

        // Track unique contributors
        if (!_isContributor[id][msg.sender]) {
            _contributors[id].push(msg.sender);
            _isContributor[id][msg.sender] = true;
        }

        contributions[id][msg.sender] += msg.value;
        c.raised += msg.value;

        emit Contributed(id, msg.sender, msg.value, c.raised);

        // Auto-succeed when goal is reached
        if (c.raised >= c.goal) {
            c.status = Status.Successful;
            emit CampaignSucceeded(id, c.raised);
        }
    }

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    //  3. MARK FAILED  (anyone, after deadline, goal not met)
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

    /**
     * @notice Transition an expired Active campaign to Failed so contributors
     *         can claim refunds. Anyone can call this.
     * @param id Campaign that has passed its deadline without reaching the goal.
     */
    function markFailed(uint256 id)
        external
        exists(id)
        onlyActive(id)
    {
        if (block.timestamp < campaigns[id].deadline)
            revert DeadlineNotReached();

        campaigns[id].status = Status.Failed;
        emit CampaignFailed(id, campaigns[id].raised);
    }

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    //  4. CANCEL  (creator, while Active)
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

    /**
     * @notice Creator cancels their campaign. Contributors can then claim refunds.
     * @param id Campaign to cancel.
     */
    function cancel(uint256 id)
        external
        exists(id)
        onlyCreator(id)
        onlyActive(id)
    {
        campaigns[id].status = Status.Cancelled;
        emit CampaignCancelled(id);
    }

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    //  5. CREATOR WITHDRAW  (100% — no fee)
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

    /**
     * @notice Creator collects 100% of raised funds after campaign succeeds.
     *         CEI pattern — `withdrawn` flagged before ETH transfer.
     * @param id Successful campaign.
     */
    function withdraw(uint256 id)
        external
        exists(id)
        onlyCreator(id)
    {
        Campaign storage c = campaigns[id];

        if (c.status != Status.Successful)
            revert GoalNotReached();
        if (c.withdrawn)
            revert AlreadyWithdrawn();

        uint256 amount = c.raised;

        // ── CEI: effects before interaction ───────────────────────────────
        c.withdrawn = true;

        (bool ok,) = payable(msg.sender).call{value: amount}("");
        if (!ok) revert TransferFailed();

        emit Withdrawn(id, msg.sender, amount);
    }

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    //  6. CLAIM REFUND  (contributor, when Failed or Cancelled)
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

    /**
     * @notice Contributor gets their full ETH back when a campaign fails or
     *         is cancelled. CEI pattern — contribution zeroed before transfer.
     * @param id Failed or cancelled campaign.
     */
    function claimRefund(uint256 id)
        external
        exists(id)
    {
        Campaign storage c = campaigns[id];

        if (c.status != Status.Failed && c.status != Status.Cancelled)
            revert GoalAlreadyReached();

        uint256 amount = contributions[id][msg.sender];
        if (amount == 0)
            revert NothingToRefund();

        // ── CEI: zero before transfer ─────────────────────────────────────
        contributions[id][msg.sender] = 0;

        (bool ok,) = payable(msg.sender).call{value: amount}("");
        if (!ok) revert TransferFailed();

        emit RefundIssued(id, msg.sender, amount);
    }

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    //  VIEW FUNCTIONS
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

    /// @notice Get a single campaign struct.
    function getCampaign(uint256 id)
        external
        view
        exists(id)
        returns (Campaign memory)
    {
        return campaigns[id];
    }

    /// @notice Get all campaigns ever created.
    function getAllCampaigns()
        external
        view
        returns (Campaign[] memory all)
    {
        all = new Campaign[](campaignCount);
        for (uint256 i = 0; i < campaignCount; i++) {
            all[i] = campaigns[i];
        }
    }

    /// @notice Progress toward goal as a percentage (0–100).
    function progressPct(uint256 id)
        external
        view
        exists(id)
        returns (uint256)
    {
        Campaign storage c = campaigns[id];
        if (c.goal == 0) return 0;
        uint256 p = (c.raised * 100) / c.goal;
        return p > 100 ? 100 : p;
    }

    /// @notice Seconds remaining until deadline (0 if already past).
    function timeLeft(uint256 id)
        external
        view
        exists(id)
        returns (uint256)
    {
        uint256 dl = campaigns[id].deadline;
        return block.timestamp >= dl ? 0 : dl - block.timestamp;
    }

    /// @notice List of all contributor addresses for a campaign.
    function getContributors(uint256 id)
        external
        view
        exists(id)
        returns (address[] memory)
    {
        return _contributors[id];
    }

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    //  ADMIN
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert ZeroAddress();
        owner = newOwner;
    }
}

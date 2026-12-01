# Block Raise

Decentralized all-or-nothing crowdfunding smart contract & Web3 app (`BlockRaise`).

* Anyone can create a campaign with a title, description, funding goal, and deadline.
* Contributors send funds before the deadline; funds remain locked in the contract until it ends.
* Goal reached by deadline → campaign = Successful; creator calls `withdraw()` to receive 100% of raised funds.
* Goal NOT reached → anyone calls `markFailed()` after deadline; contributors call `claimRefund()` for a full refund.
* Creator can `cancel()` anytime while Active → contributors claim full refunds.
* Zero platform fees. Supports low-gas EVM sidechains & L2s (Polygon, Base) as well as local Hardhat testing.

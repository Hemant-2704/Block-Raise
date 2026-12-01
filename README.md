# Block Raise

**Block Raise** is a decentralized all-or-nothing crowdfunding web application powered by Solidity smart contracts (`0.8.20`) and a React + Ethers.js v6 frontend, with support for low-fee EVM sidechains and Layer-2 networks.

---

## Overview

Traditional crowdfunding platforms charge platform fees and hold custody of user funds. **Block Raise** replaces the middleman with an on-chain smart contract ([`BlockRaise.sol`](crowdfund-final/contracts/src/BlockRaise.sol)) where funds stay locked in the contract until a campaign succeeds, fails after its deadline, or is cancelled by its creator.

### Core Rules
- **Create a Campaign:** Anyone can launch a campaign with a title, description, funding goal, and deadline (up to 365 days).
- **Contribute Funds:** Supporters send native currency (`ETH` / `POL`) directly to the contract before the deadline.
- **Goal Reached (`Successful`):** As soon as `raised >= goal`, the campaign automatically transitions to `Successful` and the creator can call `withdraw()` to claim **100% of raised funds (0% platform fee)**.
- **Goal Not Reached (`Failed`):** Once the deadline passes without reaching the goal, anyone can call `markFailed(id)` so contributors can call `claimRefund(id)` for a full refund.
- **Creator Cancellation (`Cancelled`):** A creator can call `cancel(id)` while the campaign is `Active`, immediately unlocking full refunds for all contributors.

---

## Features

- **Simple Campaign Flow:** Browse active campaigns, send funds directly, or open any campaign's dedicated detail page (`#campaign-<id>`) for its full story, deadline, contract info, and supporter breakdown.
- **Low-Fee Sidechain & L2 Support:** Built for EVM networks with sub-cent gas fees (Polygon PoS, Base, Polygon Amoy, Base Sepolia) alongside Ethereum Sepolia and Localhost Hardhat.
- **Zero-Friction Local Testing:** Includes a local Hardhat deployment script that seeds sample campaigns and an in-app local test signer picker for testing multi-user flows without real funds.
- **MetaMask Integration:** One-click network switching (`wallet_switchEthereumChain` / `wallet_addEthereumChain`) and custom contract address loading per chain.
- **Reentrancy-Safe Smart Contract:** Follows the Checks-Effects-Interactions (CEI) pattern with Solidity custom errors for gas efficiency.

---

## Supported Networks

| Network | Chain ID | Currency | Typical Gas | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| **Localhost (Hardhat)** | `31337` | `ETH` | Free | Instant local development & testing |
| **Polygon PoS** | `137` | `POL` | ~$0.001 | Low-fee EVM sidechain for small & frequent contributions |
| **Base** | `8453` | `ETH` | ~$0.001 | Low-fee Ethereum L2 settling to Ethereum security |
| **Polygon Amoy** | `80002` | `POL` | ~$0.001 | Public Polygon testnet |
| **Base Sepolia** | `84532` | `ETH` | ~$0.001 | Public Base L2 testnet |
| **Ethereum Sepolia** | `11155111` | `ETH` | Standard L1 | Ethereum L1 testnet |

---

## Project Structure

```text
Block-Raise/
├── .gitignore
├── README.md
└── crowdfund-final/
    ├── contracts/
    │   ├── foundry.toml                 # Foundry configuration
    │   ├── hardhat.config.cjs           # Hardhat config (localhost, Polygon, Base)
    │   ├── package.json
    │   ├── script/
    │   │   └── Deploy.s.sol             # Foundry deployment script
    │   ├── scripts/
    │   │   └── deploy.cjs               # Hardhat deploy + demo seed + .env generator
    │   ├── src/
    │   │   └── BlockRaise.sol           # Core all-or-nothing crowdfunding contract
    │   └── test/
    │       └── BlockRaise.test.cjs      # Hardhat unit tests
    └── frontend/
        ├── index.html
        ├── package.json
        ├── vite.config.js
        ├── .env.example
        └── src/
            ├── App.jsx                  # Main UI, wallet modal, campaign list & detail view
            ├── contract.js              # ABI, chain definitions, formatting helpers
            ├── index.css                # Dark dot-matrix styling
            └── main.jsx
```

---

## Quick Start (Local Development)

### Prerequisites
- **Node.js** (v18+ recommended) and **npm**
- Optional: **MetaMask** browser extension (not required for local Hardhat testing)

### 1. Install Dependencies
```bash
# Smart contracts
cd crowdfund-final/contracts
npm install

# Frontend
cd ../frontend
npm install
```

### 2. Run Smart Contract Tests
```bash
cd crowdfund-final/contracts
npx hardhat test
```

### 3. Start Local Blockchain Node
In terminal 1:
```bash
cd crowdfund-final/contracts
npx hardhat node --hostname 127.0.0.1 --port 8545
```

### 4. Deploy Contract & Seed Sample Campaigns
In terminal 2:
```bash
cd crowdfund-final/contracts
npx hardhat run scripts/deploy.cjs --network localhost
```
This deploys `BlockRaise.sol`, seeds 4 sample campaigns on `localhost`, and writes `VITE_CONTRACT_ADDRESS` to `crowdfund-final/frontend/.env`.

### 5. Start the Frontend
```bash
cd crowdfund-final/frontend
npm run dev
```
Open `http://127.0.0.1:5173/` in your browser. Click **Connect Wallet** to connect MetaMask or pick a local Hardhat test user.

---

## Deploying to Polygon / Base (Low-Fee Networks)

Set your deployer private key and target RPC URL in your environment (never commit private keys):

```bash
cd crowdfund-final/contracts

# Example: Polygon Amoy Testnet
set PRIVATE_KEY=0xYOUR_PRIVATE_KEY
npx hardhat run scripts/deploy.cjs --network polygonAmoy

# Example: Base Sepolia Testnet
npx hardhat run scripts/deploy.cjs --network baseSepolia
```

Then copy the deployed contract address into `crowdfund-final/frontend/.env` (or paste it directly inside the app when switching to that network).

---

## Smart Contract Interface (`BlockRaise.sol`)

### Write Functions
- `createCampaign(string title, string description, uint256 goal, uint256 deadline)`
- `contribute(uint256 id)` *(payable)*
- `markFailed(uint256 id)`
- `cancel(uint256 id)`
- `withdraw(uint256 id)`
- `claimRefund(uint256 id)`

### Read / View Functions
- `getAllCampaigns()`
- `getCampaign(uint256 id)`
- `getContributors(uint256 id)`
- `contributions(uint256 id, address contributor)`
- `progressPct(uint256 id)`
- `timeLeft(uint256 id)`

---

## License

MIT

import { ethers } from "ethers";

export const DEFAULT_CONTRACT_ADDRESS =
  import.meta.env.VITE_CONTRACT_ADDRESS || "";

export const LOCAL_RPC_URL =
  import.meta.env.VITE_LOCAL_RPC_URL || "http://127.0.0.1:8545";

export const SUPPORTED_CHAINS = {
  31337: {
    id: 31337,
    chainId: 31337n,
    chainIdHex: "0x7a69",
    name: "Localhost (Hardhat)",
    shortName: "Localhost",
    symbol: "ETH",
    gasNote: "Free instant test gas",
    why: "Local EVM test network running on your machine so you can create campaigns, send funds, and test refunds instantly with zero real money.",
    typeLabel: "Local Test Chain",
    isLowFee: true,
    rpcUrl: LOCAL_RPC_URL,
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    contractAddress: DEFAULT_CONTRACT_ADDRESS,
  },
  137: {
    id: 137,
    chainId: 137n,
    chainIdHex: "0x89",
    name: "Polygon PoS",
    shortName: "Polygon",
    symbol: "POL",
    gasNote: "~$0.001 per tx",
    why: "Low-cost EVM sidechain (~2s blocks, ~$0.001 gas) instead of $5–$30 on Ethereum L1, so small contributions aren't eaten by transaction fees.",
    typeLabel: "Low-Fee Sidechain",
    isLowFee: true,
    rpcUrl: "https://polygon-rpc.com",
    nativeCurrency: { name: "POL", symbol: "POL", decimals: 18 },
    contractAddress: import.meta.env.VITE_POLYGON_CONTRACT_ADDRESS || "",
  },
  80002: {
    id: 80002,
    chainId: 80002n,
    chainIdHex: "0x13882",
    name: "Polygon Amoy Testnet",
    shortName: "Polygon Amoy",
    symbol: "POL",
    gasNote: "~$0.001 testnet gas",
    why: "Polygon's public test sidechain for trying low-fee crowdfunding with free test POL before going live on Polygon PoS.",
    typeLabel: "Sidechain Testnet",
    isLowFee: true,
    rpcUrl: "https://rpc-amoy.polygon.technology",
    nativeCurrency: { name: "POL", symbol: "POL", decimals: 18 },
    contractAddress: import.meta.env.VITE_AMOY_CONTRACT_ADDRESS || "",
  },
  8453: {
    id: 8453,
    chainId: 8453n,
    chainIdHex: "0x2105",
    name: "Base",
    shortName: "Base",
    symbol: "ETH",
    gasNote: "~$0.001 per tx",
    why: "Low-fee Ethereum L2 (~2s blocks, ~$0.001 gas) so supporters can fund directly in ETH without mainnet gas spikes.",
    typeLabel: "Low-Fee L2",
    isLowFee: true,
    rpcUrl: "https://mainnet.base.org",
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    contractAddress: import.meta.env.VITE_BASE_CONTRACT_ADDRESS || "",
  },
  84532: {
    id: 84532,
    chainId: 84532n,
    chainIdHex: "0x14a34",
    name: "Base Sepolia Testnet",
    shortName: "Base Sepolia",
    symbol: "ETH",
    gasNote: "~$0.001 testnet gas",
    why: "Public Base L2 testnet for verifying low-fee ETH transactions before deploying to Base mainnet.",
    typeLabel: "L2 Testnet",
    isLowFee: true,
    rpcUrl: "https://sepolia.base.org",
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    contractAddress: import.meta.env.VITE_BASE_SEPOLIA_CONTRACT_ADDRESS || "",
  },
  11155111: {
    id: 11155111,
    chainId: 11155111n,
    chainIdHex: "0xaa36a7",
    name: "Ethereum Sepolia",
    shortName: "Sepolia",
    symbol: "ETH",
    gasNote: "Standard L1 testnet gas",
    why: "Ethereum's standard L1 testnet — useful for verifying L1 compatibility, though sidechains like Polygon or Base are much cheaper in production.",
    typeLabel: "L1 Testnet",
    isLowFee: false,
    rpcUrl: "https://rpc.sepolia.org",
    nativeCurrency: { name: "Sepolia Ether", symbol: "ETH", decimals: 18 },
    contractAddress:
      import.meta.env.VITE_SEPOLIA_CONTRACT_ADDRESS || DEFAULT_CONTRACT_ADDRESS,
  },
};

export const ABI = [
  "function createCampaign(string title, string description, uint256 goal, uint256 deadline) returns (uint256)",
  "function contribute(uint256 id) payable",
  "function markFailed(uint256 id)",
  "function cancel(uint256 id)",
  "function withdraw(uint256 id)",
  "function claimRefund(uint256 id)",
  "function getAllCampaigns() view returns (tuple(address creator,string title,string description,uint256 goal,uint256 deadline,uint256 raised,uint8 status,bool withdrawn)[])",
  "function contributions(uint256,address) view returns (uint256)",
  "function getContributors(uint256 id) view returns (address[])",
  "function progressPct(uint256 id) view returns (uint256)",
  "function timeLeft(uint256 id) view returns (uint256)",
  "function campaignCount() view returns (uint256)",
  "function owner() view returns (address)",
];

export const STATUS = ["Active", "Successful", "Failed", "Cancelled"];

export const fmtEth = (wei, maxDecimals = 4) => {
  try {
    const num = parseFloat(ethers.formatEther(wei));
    if (num === 0) return "0";
    return Number(num.toFixed(maxDecimals)).toString();
  } catch {
    return "0";
  }
};

export const shortAddr = (a) => (a ? `${a.slice(0, 6)}...${a.slice(-4)}` : "");

export const parseCampaign = (raw, index) => {
  const statusCode = Number(raw.status);
  const pct =
    raw.goal > 0n
      ? Math.min(100, Number((raw.raised * 100n) / raw.goal))
      : 0;
  return {
    id: index,
    creator: raw.creator,
    title: raw.title,
    description: raw.description,
    goalWei: raw.goal,
    goalFmt: fmtEth(raw.goal, 4),
    deadline: Number(raw.deadline),
    raisedWei: raw.raised,
    raisedFmt: fmtEth(raw.raised, 4),
    status: STATUS[statusCode] || "Active",
    withdrawn: Boolean(raw.withdrawn),
    pct,
    isActive: statusCode === 0,
    isSuccess: statusCode === 1,
    isFailed: statusCode === 2,
    isCancelled: statusCode === 3,
  };
};

export function toLocalDateTimeInput(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function extractErrorMessage(err) {
  return (
    err?.reason ||
    err?.info?.error?.message ||
    err?.shortMessage ||
    err?.message ||
    "Transaction failed"
  );
}

export function getSavedAddress(chainIdNum) {
  try {
    const saved = localStorage.getItem(`blockraise_addr_${chainIdNum}`);
    if (saved && ethers.isAddress(saved)) return saved;
  } catch {
    // ignore storage errors
  }
  const chain = SUPPORTED_CHAINS[chainIdNum];
  return chain?.contractAddress || DEFAULT_CONTRACT_ADDRESS;
}

export function saveChainAddress(chainIdNum, address) {
  try {
    if (ethers.isAddress(address)) {
      localStorage.setItem(`blockraise_addr_${chainIdNum}`, address);
    }
  } catch {
    // ignore
  }
}

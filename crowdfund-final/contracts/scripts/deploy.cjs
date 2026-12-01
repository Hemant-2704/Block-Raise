const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

async function main() {
  const [deployer, alice, bob, carol] = await hre.ethers.getSigners();
  console.log("Deploying BlockRaise with:", deployer.address);

  const BlockRaise = await hre.ethers.getContractFactory("BlockRaise");
  const cf = await BlockRaise.deploy();
  await cf.waitForDeployment();

  const address = await cf.getAddress();
  const network = await hre.ethers.provider.getNetwork();
  console.log("BlockRaise deployed to:", address);
  console.log("Chain ID:", network.chainId.toString());

  // Seed realistic sample campaigns on local networks so the dApp is immediately interactive
  const shouldSeed = process.env.SEED_DEMO !== "false" && network.chainId === 31337n;
  if (shouldSeed) {
    const latestBlock = await hre.ethers.provider.getBlock("latest");
    const now = latestBlock.timestamp;

    // Campaign 0: Active, partially funded (65%)
    const tx0 = await cf.connect(deployer).createCampaign(
      "Zero-Knowledge Vote Protocol",
      "Open-source privacy-preserving on-chain governance SDK with client-side Groth16 proof generation and gasless relayer support.",
      hre.ethers.parseEther("5.0"),
      now + 14 * 86400
    );
    await tx0.wait();
    await (await cf.connect(alice).contribute(0, { value: hre.ethers.parseEther("2.0") })).wait();
    await (await cf.connect(bob).contribute(0, { value: hre.ethers.parseEther("1.25") })).wait();

    // Campaign 1: Successful (100% funded), ready for creator withdraw
    const tx1 = await cf.connect(alice).createCampaign(
      "DePIN Mesh LoRaWAN Nodes",
      "Deploying 25 solar-powered decentralized wireless LoRaWAN gateways for rural IoT telemetry backed by community staking.",
      hre.ethers.parseEther("2.5"),
      now + 7 * 86400
    );
    await tx1.wait();
    await (await cf.connect(bob).contribute(1, { value: hre.ethers.parseEther("1.5") })).wait();
    await (await cf.connect(carol).contribute(1, { value: hre.ethers.parseEther("1.0") })).wait();

    // Campaign 2: Active, freshly launched (20% funded)
    const tx2 = await cf.connect(bob).createCampaign(
      "ETH Public Goods Indexer",
      "High-throughput Rust EVM event indexer with GraphQL subscriptions and verifiable merkle snapshots for DAOs.",
      hre.ethers.parseEther("10.0"),
      now + 30 * 86400
    );
    await tx2.wait();
    await (await cf.connect(carol).contribute(2, { value: hre.ethers.parseEther("2.0") })).wait();

    // Campaign 3: Cancelled campaign with refundable contribution
    const tx3 = await cf.connect(carol).createCampaign(
      "Cross-Chain NFT Bridge V1",
      "Experimental lock-and-mint bridge prototype superseded by canonical L2 messaging.",
      hre.ethers.parseEther("4.0"),
      now + 10 * 86400
    );
    await tx3.wait();
    await (await cf.connect(deployer).contribute(3, { value: hre.ethers.parseEther("0.5") })).wait();
    await (await cf.connect(carol).cancel(3)).wait();

    console.log("Seeded 4 sample campaigns on localhost.");
  }

  // Write frontend .env automatically
  const frontendEnvPath = path.resolve(__dirname, "../../frontend/.env");
  const envContent = [
    `VITE_CONTRACT_ADDRESS=${address}`,
    `VITE_DEFAULT_CHAIN_ID=${network.chainId.toString()}`,
    `VITE_LOCAL_RPC_URL=http://127.0.0.1:8545`,
    "",
  ].join("\n");
  fs.writeFileSync(frontendEnvPath, envContent, "utf8");
  console.log("Updated frontend env:", frontendEnvPath);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});

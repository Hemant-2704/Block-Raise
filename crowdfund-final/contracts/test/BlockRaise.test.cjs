const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

describe("BlockRaise", function () {
  async function deployFixture() {
    const [owner, alice, bob, carol] = await ethers.getSigners();
    const BlockRaise = await ethers.getContractFactory("BlockRaise");
    const cf = await BlockRaise.deploy();
    const now = await time.latest();
    return { cf, owner, alice, bob, carol, now };
  }

  it("creates a campaign and validates inputs", async function () {
    const { cf, alice, now } = await deployFixture();
    await expect(
      cf.connect(alice).createCampaign("Bad", "Zero goal", 0, now + 3600)
    ).to.be.revertedWithCustomError(cf, "ZeroGoal");

    await expect(
      cf.connect(alice).createCampaign("Past", "Past deadline", ethers.parseEther("1"), now - 10)
    ).to.be.revertedWithCustomError(cf, "DeadlineInPast");

    await expect(
      cf.connect(alice).createCampaign("Far", "Too far", ethers.parseEther("1"), now + 366 * 86400)
    ).to.be.revertedWithCustomError(cf, "DeadlineTooFar");

    await expect(
      cf.connect(alice).createCampaign("ZK Kit", "Privacy tools", ethers.parseEther("2"), now + 86400)
    ).to.emit(cf, "CampaignCreated");

    const all = await cf.getAllCampaigns();
    expect(all.length).to.equal(1);
    expect(all[0].title).to.equal("ZK Kit");
    expect(all[0].creator).to.equal(alice.address);
  });

  it("accepts contributions, auto-succeeds when goal met, and lets creator withdraw 100%", async function () {
    const { cf, alice, bob, carol, now } = await deployFixture();
    const goal = ethers.parseEther("2");
    await cf.connect(alice).createCampaign("Node", "Infra", goal, now + 86400);

    await cf.connect(bob).contribute(0, { value: ethers.parseEther("1") });
    expect(await cf.progressPct(0)).to.equal(50n);

    await expect(cf.connect(carol).contribute(0, { value: ethers.parseEther("1") }))
      .to.emit(cf, "CampaignSucceeded")
      .withArgs(0, goal);

    const contributors = await cf.getContributors(0);
    expect(contributors).to.deep.equal([bob.address, carol.address]);

    await expect(cf.connect(bob).withdraw(0)).to.be.revertedWithCustomError(cf, "NotCreator");

    await expect(() => cf.connect(alice).withdraw(0)).to.changeEtherBalance(alice, goal);

    await expect(cf.connect(alice).withdraw(0)).to.be.revertedWithCustomError(cf, "AlreadyWithdrawn");
  });

  it("marks expired failed campaigns and refunds contributors", async function () {
    const { cf, alice, bob, now } = await deployFixture();
    await cf.connect(alice).createCampaign("Test", "Fail path", ethers.parseEther("5"), now + 3600);
    await cf.connect(bob).contribute(0, { value: ethers.parseEther("1.5") });

    await expect(cf.connect(bob).markFailed(0)).to.be.revertedWithCustomError(cf, "DeadlineNotReached");

    await time.increase(3601);
    await expect(cf.connect(bob).contribute(0, { value: ethers.parseEther("0.1") }))
      .to.be.revertedWithCustomError(cf, "CampaignExpired");

    await expect(cf.connect(bob).markFailed(0)).to.emit(cf, "CampaignFailed");

    await expect(() => cf.connect(bob).claimRefund(0)).to.changeEtherBalance(
      bob,
      ethers.parseEther("1.5")
    );
    await expect(cf.connect(bob).claimRefund(0)).to.be.revertedWithCustomError(cf, "NothingToRefund");
  });

  it("allows creator to cancel while active and contributors to claim refund", async function () {
    const { cf, alice, bob, now } = await deployFixture();
    await cf.connect(alice).createCampaign("Cancel", "Desc", ethers.parseEther("3"), now + 3600);
    await cf.connect(bob).contribute(0, { value: ethers.parseEther("0.75") });

    await expect(cf.connect(bob).cancel(0)).to.be.revertedWithCustomError(cf, "NotCreator");
    await expect(cf.connect(alice).cancel(0)).to.emit(cf, "CampaignCancelled");

    await expect(() => cf.connect(bob).claimRefund(0)).to.changeEtherBalance(
      bob,
      ethers.parseEther("0.75")
    );
  });
});

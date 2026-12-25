const { expect } = require("chai");
const { ethers } = require("hardhat");

// Converts whole CRS into the smallest units (18 decimals)
const crs = (amount) => ethers.parseUnits(amount, 18);

// Passes only if the transaction fails with the expected error
async function expectError(transaction, errorName) {
    try {
        await transaction;
    } catch (error) {
        expect(error.message).to.include(errorName);
        return;
    }
    expect.fail("Transaction should have failed");
}

describe("CampusRewardToken", function () {
    let token, owner, student, other;

    // Deploys a fresh contract before every test
    beforeEach(async function () {
        [owner, student, other] = await ethers.getSigners();
        const Token = await ethers.getContractFactory("CampusRewardToken");
        token = await Token.deploy();
        await token.waitForDeployment();
    });

    it("1. has the correct name", async function () {
        expect(await token.name()).to.equal("Campus Reward System");
    });

    it("2. has the symbol CRS", async function () {
        expect(await token.symbol()).to.equal("CRS");
    });

    it("3. uses 18 decimals", async function () {
        expect(await token.decimals()).to.equal(18n);
    });

    it("4. has a total supply of 1,000,000", async function () {
        expect(await token.totalSupply()).to.equal(crs("1000000"));
    });

    it("5. gives the whole supply to the deployer", async function () {
        expect(await token.balanceOf(owner.address)).to.equal(crs("1000000"));
    });

    it("6. transfers tokens", async function () {
        await token.transfer(student.address, crs("100"));
        expect(await token.balanceOf(student.address)).to.equal(crs("100"));
        expect(await token.balanceOf(owner.address)).to.equal(crs("999900"));
    });

    it("7. rejects a transfer above the balance", async function () {
        await expectError(
            token.connect(student).transfer(other.address, crs("1")),
            "ERC20InsufficientBalance"
        );
    });

    it("8. approves a spender", async function () {
        await token.approve(student.address, crs("50"));
        expect(await token.allowance(owner.address, student.address)).to.equal(crs("50"));
    });

    it("9. allows a delegated transfer", async function () {
        await token.approve(student.address, crs("50"));
        await token.connect(student).transferFrom(owner.address, other.address, crs("30"));
        expect(await token.balanceOf(other.address)).to.equal(crs("30"));
        expect(await token.allowance(owner.address, student.address)).to.equal(crs("20"));
    });

    it("10. rejects a transfer above the allowance", async function () {
        await token.approve(student.address, crs("20"));
        await expectError(
            token.connect(student).transferFrom(owner.address, other.address, crs("21")),
            "ERC20InsufficientAllowance"
        );
    });

    it("11. revokes an allowance", async function () {
        await token.approve(student.address, crs("50"));
        await token.approve(student.address, 0);
        expect(await token.allowance(owner.address, student.address)).to.equal(0n);
    });
});
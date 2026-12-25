const { ethers } = require("hardhat");

async function main() {
    console.log("Deploying CRS token...");

    // Load the compiled contract, then deploy it
    const Token = await ethers.getContractFactory("CampusRewardToken");
    const token = await Token.deploy();
    await token.waitForDeployment(); // wait until it is on the chain

    console.log("Contract Address:", await token.getAddress());
    console.log("Token Name:", await token.name());
    console.log("Token Symbol:", await token.symbol());
    console.log("Total Supply:", ethers.formatUnits(await token.totalSupply(), 18));
}

// Show any error and mark the run as failed
main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
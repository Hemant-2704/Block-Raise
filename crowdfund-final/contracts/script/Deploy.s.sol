// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Script.sol";
import "forge-std/console.sol";
import "../src/BlockRaise.sol";

contract Deploy is Script {
    function run() external {
        uint256 key = vm.envUint("PRIVATE_KEY");
        vm.startBroadcast(key);
        BlockRaise cf = new BlockRaise();
        vm.stopBroadcast();
        console.log("BlockRaise deployed:", address(cf));
        console.log("Owner:", cf.owner());
    }
}

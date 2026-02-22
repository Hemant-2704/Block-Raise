// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Script.sol";
import "forge-std/console.sol";
import "../src/CrowdFund.sol";

contract Deploy is Script {
    function run() external {
        uint256 key = vm.envUint("PRIVATE_KEY");
        vm.startBroadcast(key);
        CrowdFund cf = new CrowdFund();
        vm.stopBroadcast();
        console.log("CrowdFund deployed:", address(cf));
        console.log("Owner:", cf.owner());
    }
}

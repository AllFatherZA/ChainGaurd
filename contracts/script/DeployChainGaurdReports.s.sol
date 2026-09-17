// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script} from "forge-std/Script.sol";
import {ChainGaurdReports} from "../src/ChainGaurdReports.sol";

contract DeployChainGaurdReports is Script {
    function run() external returns (ChainGaurdReports deployed) {
        vm.startBroadcast();
        deployed = new ChainGaurdReports();
        vm.stopBroadcast();
    }
}

// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script} from "forge-std/Script.sol";
import {ChainGaurdReports} from "../src/ChainGaurdReports.sol";

contract DeployChainGaurdReports is Script {
    function run() external returns (ChainGaurdReports deployed) {
        uint256 deployerPrivateKey =
    vm.parseUint(
        string.concat("0x", vm.envString("CRE_ETH_PRIVATE_KEY"))
    );

        vm.startBroadcast(deployerPrivateKey);

        deployed = new ChainGaurdReports();

        vm.stopBroadcast();
    }
}
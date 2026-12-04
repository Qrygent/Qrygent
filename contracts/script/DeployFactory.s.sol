// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {QrygentVaultFactory} from "../src/QrygentVaultFactory.sol";

contract DeployFactory is Script {
    function run() external {
        uint256 deployerPk = vm.envUint("PRIVATE_KEY");
        address defaultVerifier = vm.envAddress("VERIFIER_SIGNER_ADDRESS");

        vm.startBroadcast(deployerPk);
        QrygentVaultFactory factory = new QrygentVaultFactory(defaultVerifier);
        vm.stopBroadcast();

        console2.log("QrygentVaultFactory:", address(factory));
        console2.log("Default Verifier:", defaultVerifier);
    }
}

// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {QrygentVault} from "../src/QrygentVault.sol";

/**
 * @notice Deployment script for QrygentVault on QDay Aevum Testnet (chainId 44005).
 * @dev Requires PRIVATE_KEY and optional VERIFIER_SIGNER_ADDRESS in environment when broadcasting.
 */
contract DeployQrygent is Script {
    function run() external {
        uint256 deployerPk = vm.envUint("PRIVATE_KEY");
        address owner = vm.addr(deployerPk);
        address verifierSigner = vm.envOr("VERIFIER_SIGNER_ADDRESS", owner);

        vm.startBroadcast(deployerPk);
        QrygentVault vault = new QrygentVault(owner, verifierSigner);
        vm.stopBroadcast();

        console2.log("QrygentVault:", address(vault));
        console2.log("Owner:", owner);
        console2.log("Verifier Signer:", verifierSigner);
    }
}

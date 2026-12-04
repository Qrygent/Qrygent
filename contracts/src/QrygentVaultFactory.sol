// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;

import {QrygentVault} from "./QrygentVault.sol";

/**
 * @title QrygentVaultFactory
 * @notice One-click factory for deploying isolated, owner-controlled QrygentVault instances.
 */
contract QrygentVaultFactory {
    address public immutable defaultVerifier;

    mapping(address owner => address[] vaults) private _vaultsByOwner;
    mapping(address vault => bool) public isVault;
    address[] public allVaults;

    event VaultCreated(address indexed owner, address indexed vault, address indexed verifierSigner);

    error ZeroAddress();

    constructor(address defaultVerifier_) {
        if (defaultVerifier_ == address(0)) revert ZeroAddress();
        defaultVerifier = defaultVerifier_;
    }

    /**
     * @notice Deploys a new QrygentVault owned by msg.sender.
     * @param verifierSigner Optional custom verifier address; pass address(0) to use defaultVerifier.
     */
    function createVault(address verifierSigner) external returns (address vaultAddr) {
        address effectiveVerifier = verifierSigner == address(0) ? defaultVerifier : verifierSigner;
        QrygentVault vault = new QrygentVault(msg.sender, effectiveVerifier);
        vaultAddr = address(vault);

        _vaultsByOwner[msg.sender].push(vaultAddr);
        isVault[vaultAddr] = true;
        allVaults.push(vaultAddr);

        emit VaultCreated(msg.sender, vaultAddr, effectiveVerifier);
    }

    function getVaults(address owner) external view returns (address[] memory) {
        return _vaultsByOwner[owner];
    }

    function totalVaults() external view returns (uint256) {
        return allVaults.length;
    }
}

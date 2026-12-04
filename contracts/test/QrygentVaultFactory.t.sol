// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {QrygentVault} from "../src/QrygentVault.sol";
import {QrygentVaultFactory} from "../src/QrygentVaultFactory.sol";

contract QrygentVaultFactoryTest is Test {
    QrygentVaultFactory internal factory;
    address internal defaultVerifier = address(0x06291EfD362f0ab430f86caE37Df463315a5C55f);
    address internal alice = address(0xA11CE);
    address internal bob = address(0xB0B);

    function setUp() public {
        factory = new QrygentVaultFactory(defaultVerifier);
    }

    function test_CreateVaultAssignsCallerAsOwner() public {
        vm.prank(alice);
        address aliceVault = factory.createVault(address(0));

        assertTrue(factory.isVault(aliceVault));
        assertEq(factory.totalVaults(), 1);

        address[] memory aliceVaults = factory.getVaults(alice);
        assertEq(aliceVaults.length, 1);
        assertEq(aliceVaults[0], aliceVault);

        QrygentVault v = QrygentVault(aliceVault);
        assertEq(v.owner(), alice);
        assertEq(v.verifierSigner(), defaultVerifier);
    }

    function test_CreateVaultSupportsCustomVerifierAndMultipleUsers() public {
        address customVerifier = address(0x9999);
        vm.prank(alice);
        address v1 = factory.createVault(address(0));

        vm.prank(bob);
        address v2 = factory.createVault(customVerifier);

        assertTrue(v1 != v2);
        assertEq(factory.totalVaults(), 2);
        assertEq(QrygentVault(v2).owner(), bob);
        assertEq(QrygentVault(v2).verifierSigner(), customVerifier);
    }

    function test_RevertOnZeroDefaultVerifier() public {
        vm.expectRevert(QrygentVaultFactory.ZeroAddress.selector);
        new QrygentVaultFactory(address(0));
    }
}

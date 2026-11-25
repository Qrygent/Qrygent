// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {QrygentVault} from "../src/QrygentVault.sol";

contract TestERC20 is ERC20 {
    uint8 private immutable _decimals;

    constructor(string memory name_, string memory symbol_, uint8 decimals_) ERC20(name_, symbol_) {
        _decimals = decimals_;
    }

    function decimals() public view override returns (uint8) {
        return _decimals;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

contract RevertingTransferERC20 is ERC20 {
    bool public shouldRevertTransfer;

    constructor() ERC20("Reverting Token", "REV") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function setShouldRevert(bool v) external {
        shouldRevertTransfer = v;
    }

    function transfer(address to, uint256 value) public override returns (bool) {
        if (shouldRevertTransfer) revert("TRANSFER_FAILED");
        return super.transfer(to, value);
    }
}

contract ReentrantERC20 is ERC20 {
    QrygentVault public targetVault;
    QrygentVault.PaymentRequest public reentryReq;
    QrygentVault.PaymentAttestation public reentryAtt;
    bytes public reentrySig;
    bool public attackArmed;

    constructor() ERC20("Reentrant Token", "REENT") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function armAttack(
        QrygentVault vault_,
        QrygentVault.PaymentRequest memory req_,
        QrygentVault.PaymentAttestation memory att_,
        bytes memory sig_
    ) external {
        targetVault = vault_;
        reentryReq = req_;
        reentryAtt = att_;
        reentrySig = sig_;
        attackArmed = true;
    }

    function transfer(address to, uint256 value) public override returns (bool) {
        if (attackArmed) {
            attackArmed = false;
            targetVault.executePayment(reentryReq, reentryAtt, reentrySig);
        }
        return super.transfer(to, value);
    }
}

contract QrygentVaultTest is Test {
    QrygentVault internal vault;
    TestERC20 internal token;

    uint256 internal ownerPk = 0xA11CE;
    address internal owner = vm.addr(ownerPk);

    uint256 internal verifierPk = 0xB0B;
    address internal verifier = vm.addr(verifierPk);

    uint256 internal altVerifierPk = 0xC0C;
    address internal altVerifier = vm.addr(altVerifierPk);

    address internal recipient = address(0x3333333333333333333333333333333333333333);
    address internal unapprovedRecipient = address(0x4444444444444444444444444444444444444444);
    address internal relayer = address(0x5555555555555555555555555555555555555555);

    bytes32 internal constant AGENT_ID = 0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa;
    bytes32 internal constant KEY_ID = 0x1111111111111111111111111111111111111111111111111111111111111111;
    bytes32 internal constant MANDATE_ID = 0xcccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc;

    uint256 internal constant ONE_USDC = 1_000_000;

    function setUp() public {
        vm.warp(1_800_000_000);
        vm.startPrank(owner);
        token = new TestERC20("Test USD8", "tUSD8", 8);
        vault = new QrygentVault(owner, verifier);

        token.mint(owner, 10_000 * ONE_USDC);
        token.approve(address(vault), type(uint256).max);
        vault.deposit(address(token), 5_000 * ONE_USDC);

        address[] memory recipients = new address[](1);
        recipients[0] = recipient;
        vault.createMandate(
            MANDATE_ID, AGENT_ID, address(token), recipients, 500 * ONE_USDC, 1_000 * ONE_USDC, block.timestamp + 1 days
        );
        vm.stopPrank();
    }

    function _signAttestation(QrygentVault.PaymentAttestation memory att, uint256 pk)
        internal
        view
        returns (bytes memory)
    {
        bytes32 digest = vault.hashPaymentAttestation(att);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, digest);
        return abi.encodePacked(r, s, v);
    }

    function _buildValidRequest(uint256 amount, bytes32 nonce)
        internal
        view
        returns (QrygentVault.PaymentRequest memory req, QrygentVault.PaymentAttestation memory att, bytes memory sig)
    {
        req = QrygentVault.PaymentRequest({
            chainId: block.chainid,
            vault: address(vault),
            agentId: AGENT_ID,
            keyId: KEY_ID,
            mandateId: MANDATE_ID,
            token: address(token),
            recipient: recipient,
            amount: amount,
            nonce: nonce,
            deadline: block.timestamp + 300
        });
        bytes32 reqDigest = vault.computeRequestDigest(req);
        att = QrygentVault.PaymentAttestation({
            requestDigest: reqDigest,
            agentId: AGENT_ID,
            mandateId: MANDATE_ID,
            nonce: nonce,
            deadline: block.timestamp + 120
        });
        sig = _signAttestation(att, verifierPk);
    }

    function test_CanonicalTestVectorParity() public {
        // Matches docs/CANONICAL_TEST_VECTOR.json exactly
        vm.chainId(11155111);
        address vectorVault = 0x2222222222222222222222222222222222222222;
        vm.etch(vectorVault, address(vault).code);
        QrygentVault parityVault = QrygentVault(vectorVault);

        QrygentVault.PaymentRequest memory req = QrygentVault.PaymentRequest({
            chainId: 11155111,
            vault: vectorVault,
            agentId: AGENT_ID,
            keyId: KEY_ID,
            mandateId: MANDATE_ID,
            token: 0x1111111111111111111111111111111111111111,
            recipient: recipient,
            amount: 250_000_000,
            nonce: 0x0101010101010101010101010101010101010101010101010101010101010101,
            deadline: 1_800_000_300
        });

        bytes32 reqDigest = parityVault.computeRequestDigest(req);
        assertEq(reqDigest, 0x47bf2521e0383322710c58910654ae992c2c97db3ac137818092e065276d6a89);

        QrygentVault.PaymentAttestation memory att = QrygentVault.PaymentAttestation({
            requestDigest: reqDigest,
            agentId: AGENT_ID,
            mandateId: MANDATE_ID,
            nonce: 0x0101010101010101010101010101010101010101010101010101010101010101,
            deadline: 1_800_000_120
        });

        bytes32 eip712Digest = parityVault.hashPaymentAttestation(att);
        assertEq(eip712Digest, 0x6aff53e6f88587a333b2a78ff2d98ca5cc8d729bbdd1cbdb607538fbe8421192);
    }

    function test_ExecuteValidPaymentAndUpdateBudget() public {
        (QrygentVault.PaymentRequest memory req, QrygentVault.PaymentAttestation memory att, bytes memory sig) =
            _buildValidRequest(250 * ONE_USDC, bytes32(uint256(1)));

        vm.prank(relayer);
        vault.executePayment(req, att, sig);

        assertEq(token.balanceOf(recipient), 250 * ONE_USDC);
        assertEq(vault.vaultBalances(address(token)), 4_750 * ONE_USDC);
        assertEq(vault.remainingBudget(MANDATE_ID), 750 * ONE_USDC);
        assertTrue(vault.usedNonces(AGENT_ID, req.nonce));
        assertTrue(vault.usedDigests(att.requestDigest));
    }

    function test_RejectsTamperedAmount() public {
        (QrygentVault.PaymentRequest memory req, QrygentVault.PaymentAttestation memory att, bytes memory sig) =
            _buildValidRequest(100 * ONE_USDC, bytes32(uint256(2)));

        req.amount = 200 * ONE_USDC;
        vm.expectRevert(QrygentVault.DigestMismatch.selector);
        vault.executePayment(req, att, sig);
    }

    function test_RejectsInvalidVerifierSignature() public {
        (QrygentVault.PaymentRequest memory req, QrygentVault.PaymentAttestation memory att,) =
            _buildValidRequest(100 * ONE_USDC, bytes32(uint256(3)));

        bytes memory badSig = _signAttestation(att, altVerifierPk);
        vm.expectRevert(QrygentVault.InvalidVerifierSignature.selector);
        vault.executePayment(req, att, badSig);
    }

    function test_RejectsUnapprovedRecipient() public {
        (QrygentVault.PaymentRequest memory req, QrygentVault.PaymentAttestation memory att,) =
            _buildValidRequest(100 * ONE_USDC, bytes32(uint256(4)));

        req.recipient = unapprovedRecipient;
        att.requestDigest = vault.computeRequestDigest(req);
        bytes memory sig = _signAttestation(att, verifierPk);

        vm.expectRevert(QrygentVault.RecipientNotAllowed.selector);
        vault.executePayment(req, att, sig);
    }

    function test_EnforcesPerPaymentCapBoundary() public {
        // Exact cap succeeds
        (QrygentVault.PaymentRequest memory req1, QrygentVault.PaymentAttestation memory att1, bytes memory sig1) =
            _buildValidRequest(500 * ONE_USDC, bytes32(uint256(5)));
        vault.executePayment(req1, att1, sig1);

        // Cap + 1 fails
        (QrygentVault.PaymentRequest memory req2, QrygentVault.PaymentAttestation memory att2, bytes memory sig2) =
            _buildValidRequest(500 * ONE_USDC + 1, bytes32(uint256(6)));
        vm.expectRevert(QrygentVault.PaymentLimitExceeded.selector);
        vault.executePayment(req2, att2, sig2);
    }

    function test_EnforcesAggregateBudgetBoundary() public {
        (QrygentVault.PaymentRequest memory r1, QrygentVault.PaymentAttestation memory a1, bytes memory s1) =
            _buildValidRequest(500 * ONE_USDC, bytes32(uint256(7)));
        vault.executePayment(r1, a1, s1);

        (QrygentVault.PaymentRequest memory r2, QrygentVault.PaymentAttestation memory a2, bytes memory s2) =
            _buildValidRequest(500 * ONE_USDC, bytes32(uint256(8)));
        vault.executePayment(r2, a2, s2);

        assertEq(vault.remainingBudget(MANDATE_ID), 0);

        (QrygentVault.PaymentRequest memory r3, QrygentVault.PaymentAttestation memory a3, bytes memory s3) =
            _buildValidRequest(1, bytes32(uint256(9)));
        vm.expectRevert(QrygentVault.BudgetExceeded.selector);
        vault.executePayment(r3, a3, s3);
    }

    function test_RejectsReplayedNonce() public {
        (QrygentVault.PaymentRequest memory req, QrygentVault.PaymentAttestation memory att, bytes memory sig) =
            _buildValidRequest(100 * ONE_USDC, bytes32(uint256(10)));

        vault.executePayment(req, att, sig);

        vm.expectRevert(QrygentVault.NonceAlreadyUsed.selector);
        vault.executePayment(req, att, sig);
    }

    function test_RejectsRevokedMandate() public {
        (QrygentVault.PaymentRequest memory req, QrygentVault.PaymentAttestation memory att, bytes memory sig) =
            _buildValidRequest(100 * ONE_USDC, bytes32(uint256(11)));

        vm.prank(owner);
        vault.revokeMandate(MANDATE_ID);

        vm.expectRevert(QrygentVault.MandateRevokedError.selector);
        vault.executePayment(req, att, sig);
    }

    function test_RejectsExpiredAttestation() public {
        (QrygentVault.PaymentRequest memory req, QrygentVault.PaymentAttestation memory att, bytes memory sig) =
            _buildValidRequest(100 * ONE_USDC, bytes32(uint256(12)));

        // Attestation expired while request deadline is still valid
        vm.warp(att.deadline);
        vm.expectRevert(QrygentVault.AttestationExpired.selector);
        vault.executePayment(req, att, sig);
    }

    function test_RejectsExpiredRequest() public {
        (QrygentVault.PaymentRequest memory req, QrygentVault.PaymentAttestation memory att, bytes memory sig) =
            _buildValidRequest(100 * ONE_USDC, bytes32(uint256(120)));

        vm.warp(req.deadline);
        vm.expectRevert(QrygentVault.RequestExpired.selector);
        vault.executePayment(req, att, sig);
    }

    function test_RemovedRecipientCannotReceivePayment() public {
        address[] memory addList = new address[](0);
        address[] memory removeList = new address[](1);
        removeList[0] = recipient;

        vm.prank(owner);
        vault.updateMandate(MANDATE_ID, 500 * ONE_USDC, 1_000 * ONE_USDC, block.timestamp + 1 days, addList, removeList);

        assertFalse(vault.isRecipientAllowed(MANDATE_ID, recipient));

        (QrygentVault.PaymentRequest memory req, QrygentVault.PaymentAttestation memory att, bytes memory sig) =
            _buildValidRequest(50 * ONE_USDC, bytes32(uint256(78)));

        vm.expectRevert(QrygentVault.RecipientNotAllowed.selector);
        vault.executePayment(req, att, sig);
    }

    function test_FeeOnTransferDepositAccountsActualReceived() public {
        FeeOnTransferERC20 feeToken = new FeeOnTransferERC20();
        feeToken.mint(owner, 1_000 * ONE_USDC);

        vm.startPrank(owner);
        feeToken.approve(address(vault), 1_000 * ONE_USDC);
        vault.deposit(address(feeToken), 1_000 * ONE_USDC);
        vm.stopPrank();

        // 5% fee deducted on transferFrom -> 950 * ONE_USDC actually received
        assertEq(vault.vaultBalances(address(feeToken)), 950 * ONE_USDC);
    }

    function test_VerifierRotationAndBoundedAuthority() public {
        // Verifier cannot withdraw or revoke mandates
        vm.prank(verifier);
        vm.expectRevert();
        vault.withdraw(address(token), 1 * ONE_USDC);

        vm.prank(verifier);
        vm.expectRevert();
        vault.revokeMandate(MANDATE_ID);

        // Owner rotates verifier
        vm.prank(owner);
        vault.setVerifierSigner(altVerifier);

        (QrygentVault.PaymentRequest memory req, QrygentVault.PaymentAttestation memory att,) =
            _buildValidRequest(50 * ONE_USDC, bytes32(uint256(13)));

        // Old verifier sig fails
        bytes memory oldSig = _signAttestation(att, verifierPk);
        vm.expectRevert(QrygentVault.InvalidVerifierSignature.selector);
        vault.executePayment(req, att, oldSig);

        // New verifier sig succeeds
        bytes memory newSig = _signAttestation(att, altVerifierPk);
        vault.executePayment(req, att, newSig);
        assertEq(token.balanceOf(recipient), 50 * ONE_USDC);
    }

    function test_OwnerWithdrawAndInsufficientVaultBalance() public {
        vm.prank(owner);
        vault.withdraw(address(token), 4_800 * ONE_USDC);
        assertEq(vault.vaultBalances(address(token)), 200 * ONE_USDC);

        (QrygentVault.PaymentRequest memory req, QrygentVault.PaymentAttestation memory att, bytes memory sig) =
            _buildValidRequest(300 * ONE_USDC, bytes32(uint256(14)));

        vm.expectRevert(QrygentVault.InsufficientVaultBalance.selector);
        vault.executePayment(req, att, sig);
    }

    function test_Ownable2StepRequiresAcceptance() public {
        address newOwner = address(0x9999999999999999999999999999999999999999);
        vm.prank(owner);
        vault.transferOwnership(newOwner);

        // Pending owner cannot act yet; original owner still retains control
        assertEq(vault.owner(), owner);
        assertEq(vault.pendingOwner(), newOwner);

        vm.prank(newOwner);
        vm.expectRevert();
        vault.revokeMandate(MANDATE_ID);

        vm.prank(newOwner);
        vault.acceptOwnership();
        assertEq(vault.owner(), newOwner);
    }

    function test_PerAgentNonceIsolationAcrossAgentsAndMandates() public {
        bytes32 agentB = 0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb;
        bytes32 mandateA2 = 0xdddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd;
        bytes32 mandateB = 0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee;
        bytes32 sharedNonce = bytes32(uint256(42));

        address[] memory recipients = new address[](1);
        recipients[0] = recipient;

        vm.startPrank(owner);
        vault.createMandate(
            mandateA2, AGENT_ID, address(token), recipients, 500 * ONE_USDC, 1_000 * ONE_USDC, block.timestamp + 1 days
        );
        vault.createMandate(
            mandateB, agentB, address(token), recipients, 500 * ONE_USDC, 1_000 * ONE_USDC, block.timestamp + 1 days
        );
        vm.stopPrank();

        // Agent A uses sharedNonce on MANDATE_ID
        {
            (
                QrygentVault.PaymentRequest memory reqA1,
                QrygentVault.PaymentAttestation memory attA1,
                bytes memory sigA1
            ) = _buildValidRequest(50 * ONE_USDC, sharedNonce);
            vault.executePayment(reqA1, attA1, sigA1);
        }

        // Agent A CANNOT reuse sharedNonce on another mandate (mandateA2)
        {
            QrygentVault.PaymentRequest memory reqA2 = QrygentVault.PaymentRequest({
                chainId: block.chainid,
                vault: address(vault),
                agentId: AGENT_ID,
                keyId: KEY_ID,
                mandateId: mandateA2,
                token: address(token),
                recipient: recipient,
                amount: 50 * ONE_USDC,
                nonce: sharedNonce,
                deadline: block.timestamp + 300
            });
            QrygentVault.PaymentAttestation memory attA2 = QrygentVault.PaymentAttestation({
                requestDigest: vault.computeRequestDigest(reqA2),
                agentId: AGENT_ID,
                mandateId: mandateA2,
                nonce: sharedNonce,
                deadline: block.timestamp + 120
            });
            bytes memory sigA2 = _signAttestation(attA2, verifierPk);
            vm.expectRevert(QrygentVault.NonceAlreadyUsed.selector);
            vault.executePayment(reqA2, attA2, sigA2);
        }

        // Agent B CAN use sharedNonce independently on mandateB
        {
            QrygentVault.PaymentRequest memory reqB = QrygentVault.PaymentRequest({
                chainId: block.chainid,
                vault: address(vault),
                agentId: agentB,
                keyId: KEY_ID,
                mandateId: mandateB,
                token: address(token),
                recipient: recipient,
                amount: 50 * ONE_USDC,
                nonce: sharedNonce,
                deadline: block.timestamp + 300
            });
            QrygentVault.PaymentAttestation memory attB = QrygentVault.PaymentAttestation({
                requestDigest: vault.computeRequestDigest(reqB),
                agentId: agentB,
                mandateId: mandateB,
                nonce: sharedNonce,
                deadline: block.timestamp + 120
            });
            bytes memory sigB = _signAttestation(attB, verifierPk);
            vault.executePayment(reqB, attB, sigB);
            assertTrue(vault.usedNonces(agentB, sharedNonce));
        }
    }

    function test_RejectsZeroNonce() public {
        (QrygentVault.PaymentRequest memory req, QrygentVault.PaymentAttestation memory att, bytes memory sig) =
            _buildValidRequest(50 * ONE_USDC, bytes32(0));

        vm.expectRevert(QrygentVault.ZeroNonce.selector);
        vault.executePayment(req, att, sig);
    }

    function test_RejectsAttestationDeadlineExceedingRequestDeadline() public {
        QrygentVault.PaymentRequest memory req = QrygentVault.PaymentRequest({
            chainId: block.chainid,
            vault: address(vault),
            agentId: AGENT_ID,
            keyId: KEY_ID,
            mandateId: MANDATE_ID,
            token: address(token),
            recipient: recipient,
            amount: 50 * ONE_USDC,
            nonce: bytes32(uint256(77)),
            deadline: block.timestamp + 100
        });
        QrygentVault.PaymentAttestation memory att = QrygentVault.PaymentAttestation({
            requestDigest: vault.computeRequestDigest(req),
            agentId: AGENT_ID,
            mandateId: MANDATE_ID,
            nonce: bytes32(uint256(77)),
            deadline: block.timestamp + 200
        });
        bytes memory sig = _signAttestation(att, verifierPk);

        vm.expectRevert(QrygentVault.AttestationDeadlineExceedsRequest.selector);
        vault.executePayment(req, att, sig);
    }

    function test_RecoverExcessTokenWithoutTouchingVaultBalances() public {
        uint256 directTransfer = 250 * ONE_USDC;
        vm.prank(owner);
        token.transfer(address(vault), directTransfer);

        // Accounted vault balance remains 5,000 * ONE_USDC
        assertEq(vault.vaultBalances(address(token)), 5_000 * ONE_USDC);

        address recoveryAddr = address(0x7777777777777777777777777777777777777777);
        vm.prank(owner);
        vault.recoverExcessToken(address(token), recoveryAddr);

        assertEq(token.balanceOf(recoveryAddr), directTransfer);
        assertEq(vault.vaultBalances(address(token)), 5_000 * ONE_USDC);

        // Reverts when no excess remains
        vm.prank(owner);
        vm.expectRevert(QrygentVault.NoExcessBalance.selector);
        vault.recoverExcessToken(address(token), recoveryAddr);
    }

    function test_FailedTokenTransferRollsBackNonceAndBudget() public {
        RevertingTransferERC20 revToken = new RevertingTransferERC20();
        revToken.mint(owner, 1_000 * ONE_USDC);

        bytes32 revMandate = keccak256("REV_MANDATE");
        bytes32 revNonce = bytes32(uint256(901));
        address[] memory recipients = new address[](1);
        recipients[0] = recipient;

        vm.startPrank(owner);
        revToken.approve(address(vault), type(uint256).max);
        vault.deposit(address(revToken), 500 * ONE_USDC);
        vault.createMandate(
            revMandate,
            AGENT_ID,
            address(revToken),
            recipients,
            200 * ONE_USDC,
            500 * ONE_USDC,
            block.timestamp + 1 days
        );
        vm.stopPrank();

        revToken.setShouldRevert(true);

        QrygentVault.PaymentRequest memory req = QrygentVault.PaymentRequest({
            chainId: block.chainid,
            vault: address(vault),
            agentId: AGENT_ID,
            keyId: KEY_ID,
            mandateId: revMandate,
            token: address(revToken),
            recipient: recipient,
            amount: 100 * ONE_USDC,
            nonce: revNonce,
            deadline: block.timestamp + 300
        });
        QrygentVault.PaymentAttestation memory att = QrygentVault.PaymentAttestation({
            requestDigest: vault.computeRequestDigest(req),
            agentId: AGENT_ID,
            mandateId: revMandate,
            nonce: revNonce,
            deadline: block.timestamp + 120
        });
        bytes memory sig = _signAttestation(att, verifierPk);

        vm.expectRevert(bytes("TRANSFER_FAILED"));
        vault.executePayment(req, att, sig);

        // Nonce, digest, budget, and vault balance are all rolled back
        assertFalse(vault.usedNonces(AGENT_ID, revNonce));
        assertFalse(vault.usedDigests(att.requestDigest));
        assertEq(vault.remainingBudget(revMandate), 500 * ONE_USDC);
        assertEq(vault.vaultBalances(address(revToken)), 500 * ONE_USDC);
    }

    function test_ReentrancyAttemptInTokenTransferFails() public {
        ReentrantERC20 reentToken = new ReentrantERC20();
        reentToken.mint(owner, 1_000 * ONE_USDC);

        bytes32 reentMandate = keccak256("REENT_MANDATE");
        bytes32 reentNonce = bytes32(uint256(902));
        address[] memory recipients = new address[](1);
        recipients[0] = recipient;

        vm.startPrank(owner);
        reentToken.approve(address(vault), type(uint256).max);
        vault.deposit(address(reentToken), 500 * ONE_USDC);
        vault.createMandate(
            reentMandate,
            AGENT_ID,
            address(reentToken),
            recipients,
            200 * ONE_USDC,
            500 * ONE_USDC,
            block.timestamp + 1 days
        );
        vm.stopPrank();

        QrygentVault.PaymentRequest memory req = QrygentVault.PaymentRequest({
            chainId: block.chainid,
            vault: address(vault),
            agentId: AGENT_ID,
            keyId: KEY_ID,
            mandateId: reentMandate,
            token: address(reentToken),
            recipient: recipient,
            amount: 100 * ONE_USDC,
            nonce: reentNonce,
            deadline: block.timestamp + 300
        });
        QrygentVault.PaymentAttestation memory att = QrygentVault.PaymentAttestation({
            requestDigest: vault.computeRequestDigest(req),
            agentId: AGENT_ID,
            mandateId: reentMandate,
            nonce: reentNonce,
            deadline: block.timestamp + 120
        });
        bytes memory sig = _signAttestation(att, verifierPk);

        // Second completely valid, permissionless executePayment payload for the reentrant callback
        bytes32 reentNonce2 = bytes32(uint256(903));
        QrygentVault.PaymentRequest memory req2 = QrygentVault.PaymentRequest({
            chainId: block.chainid,
            vault: address(vault),
            agentId: AGENT_ID,
            keyId: KEY_ID,
            mandateId: reentMandate,
            token: address(reentToken),
            recipient: recipient,
            amount: 100 * ONE_USDC,
            nonce: reentNonce2,
            deadline: block.timestamp + 300
        });
        QrygentVault.PaymentAttestation memory att2 = QrygentVault.PaymentAttestation({
            requestDigest: vault.computeRequestDigest(req2),
            agentId: AGENT_ID,
            mandateId: reentMandate,
            nonce: reentNonce2,
            deadline: block.timestamp + 120
        });
        bytes memory sig2 = _signAttestation(att2, verifierPk);

        reentToken.armAttack(vault, req2, att2, sig2);

        vm.expectRevert(ReentrancyGuard.ReentrancyGuardReentrantCall.selector);
        vault.executePayment(req, att, sig);

        // State and callback flag remain rolled back after failed reentrancy
        assertTrue(reentToken.attackArmed());
        assertFalse(vault.usedNonces(AGENT_ID, reentNonce));
        assertFalse(vault.usedDigests(att.requestDigest));
        assertFalse(vault.usedNonces(AGENT_ID, reentNonce2));
        assertFalse(vault.usedDigests(att2.requestDigest));
        assertEq(vault.remainingBudget(reentMandate), 500 * ONE_USDC);
        assertEq(vault.vaultBalances(address(reentToken)), 500 * ONE_USDC);
    }

    function test_RejectsExpiredMandate() public {
        QrygentVault.PaymentRequest memory req = QrygentVault.PaymentRequest({
            chainId: block.chainid,
            vault: address(vault),
            agentId: AGENT_ID,
            keyId: KEY_ID,
            mandateId: MANDATE_ID,
            token: address(token),
            recipient: recipient,
            amount: 100 * ONE_USDC,
            nonce: bytes32(uint256(100)),
            deadline: block.timestamp + 2 days
        });
        QrygentVault.PaymentAttestation memory att = QrygentVault.PaymentAttestation({
            requestDigest: vault.computeRequestDigest(req),
            agentId: AGENT_ID,
            mandateId: MANDATE_ID,
            nonce: bytes32(uint256(100)),
            deadline: block.timestamp + 2 days
        });
        bytes memory sig = _signAttestation(att, verifierPk);

        // Warp 1s past 1-day mandate expiry while request & attestation deadlines are still valid
        vm.warp(block.timestamp + 1 days + 1);
        vm.expectRevert(QrygentVault.MandateExpired.selector);
        vault.executePayment(req, att, sig);
    }

    function test_RejectsAttestationBindingMismatch() public {
        (QrygentVault.PaymentRequest memory req, QrygentVault.PaymentAttestation memory att,) =
            _buildValidRequest(50 * ONE_USDC, bytes32(uint256(101)));

        // 1. Mismatched agentId
        QrygentVault.PaymentAttestation memory badAgent = QrygentVault.PaymentAttestation({
            requestDigest: att.requestDigest,
            agentId: bytes32(uint256(999)),
            mandateId: att.mandateId,
            nonce: att.nonce,
            deadline: att.deadline
        });
        bytes memory sig1 = _signAttestation(badAgent, verifierPk);
        vm.expectRevert(QrygentVault.AttestationBindingMismatch.selector);
        vault.executePayment(req, badAgent, sig1);

        // 2. Mismatched mandateId
        QrygentVault.PaymentAttestation memory badMandate = QrygentVault.PaymentAttestation({
            requestDigest: att.requestDigest,
            agentId: att.agentId,
            mandateId: bytes32(uint256(999)),
            nonce: att.nonce,
            deadline: att.deadline
        });
        bytes memory sig2 = _signAttestation(badMandate, verifierPk);
        vm.expectRevert(QrygentVault.AttestationBindingMismatch.selector);
        vault.executePayment(req, badMandate, sig2);

        // 3. Mismatched nonce
        QrygentVault.PaymentAttestation memory badNonce = QrygentVault.PaymentAttestation({
            requestDigest: att.requestDigest,
            agentId: att.agentId,
            mandateId: att.mandateId,
            nonce: bytes32(uint256(999)),
            deadline: att.deadline
        });
        bytes memory sig3 = _signAttestation(badNonce, verifierPk);
        vm.expectRevert(QrygentVault.AttestationBindingMismatch.selector);
        vault.executePayment(req, badNonce, sig3);
    }

    function test_RejectsWrongChainAndWrongVault() public {
        (QrygentVault.PaymentRequest memory req1, QrygentVault.PaymentAttestation memory att1, bytes memory sig1) =
            _buildValidRequest(50 * ONE_USDC, bytes32(uint256(102)));
        req1.chainId = block.chainid + 1;
        vm.expectRevert(QrygentVault.WrongChain.selector);
        vault.executePayment(req1, att1, sig1);

        (QrygentVault.PaymentRequest memory req2, QrygentVault.PaymentAttestation memory att2, bytes memory sig2) =
            _buildValidRequest(50 * ONE_USDC, bytes32(uint256(103)));
        req2.vault = address(0x123456);
        vm.expectRevert(QrygentVault.WrongVault.selector);
        vault.executePayment(req2, att2, sig2);
    }
}

contract FeeOnTransferERC20 is ERC20 {
    uint256 public constant FEE_BPS = 500; // 5%

    constructor() ERC20("Fee Token", "FEE") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function transferFrom(address from, address to, uint256 value) public override returns (bool) {
        uint256 fee = (value * FEE_BPS) / 10_000;
        uint256 net = value - fee;
        _spendAllowance(from, msg.sender, value);
        _transfer(from, to, net);
        if (fee > 0) {
            _burn(from, fee);
        }
        return true;
    }
}

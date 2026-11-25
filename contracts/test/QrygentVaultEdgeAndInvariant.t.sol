// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {QrygentVault} from "../src/QrygentVault.sol";

contract StandardToken is ERC20 {
    constructor() ERC20("Standard", "STD") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

contract ReturnFalseERC20 is ERC20 {
    bool public returnFalseOnTransfer;

    constructor() ERC20("ReturnFalse", "RETF") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function setReturnFalse(bool v) external {
        returnFalseOnTransfer = v;
    }

    function transfer(address to, uint256 value) public override returns (bool) {
        if (returnFalseOnTransfer) return false;
        return super.transfer(to, value);
    }
}

/// @notice Non-standard ERC-20 (like USDT) whose transfer/transferFrom return no data
contract NoReturnDataERC20 {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function approve(address spender, uint256 amount) external {
        allowance[msg.sender][spender] = amount;
    }

    function transfer(address to, uint256 amount) external {
        require(balanceOf[msg.sender] >= amount, "BAL");
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
    }

    function transferFrom(address from, address to, uint256 amount) external {
        require(balanceOf[from] >= amount, "BAL");
        require(allowance[from][msg.sender] >= amount, "ALLOW");
        allowance[from][msg.sender] -= amount;
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
    }
}

contract FeeTokenOut is ERC20 {
    uint256 public constant FEE_BPS = 500; // 5%

    constructor() ERC20("FeeOut", "FEEO") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function transfer(address to, uint256 value) public override returns (bool) {
        uint256 fee = (value * FEE_BPS) / 10_000;
        _transfer(msg.sender, to, value - fee);
        if (fee > 0) _burn(msg.sender, fee);
        return true;
    }
}

contract QrygentVaultEdgeTest is Test {
    QrygentVault internal vault;
    StandardToken internal token;

    uint256 internal ownerPk = 0xA11CE;
    address internal owner = vm.addr(ownerPk);
    uint256 internal verifierPk = 0xB0B;
    address internal verifier = vm.addr(verifierPk);
    address internal recipient = address(0x3333333333333333333333333333333333333333);

    bytes32 internal constant AGENT_ID = keccak256("AGENT_EDGE");
    bytes32 internal constant KEY_ID = keccak256("KEY_EDGE");
    bytes32 internal constant MANDATE_ID = keccak256("MANDATE_EDGE");
    uint256 internal constant UNIT = 1_000_000;

    function setUp() public {
        vm.warp(1_800_000_000);
        vm.startPrank(owner);
        token = new StandardToken();
        vault = new QrygentVault(owner, verifier);
        token.mint(owner, 10_000 * UNIT);
        token.approve(address(vault), type(uint256).max);
        vault.deposit(address(token), 5_000 * UNIT);

        address[] memory recipients = new address[](1);
        recipients[0] = recipient;
        vault.createMandate(
            MANDATE_ID, AGENT_ID, address(token), recipients, 500 * UNIT, 1_000 * UNIT, block.timestamp + 1 days
        );
        vm.stopPrank();
    }

    function _sign(QrygentVault.PaymentAttestation memory att, uint256 pk) internal view returns (bytes memory) {
        bytes32 digest = vault.hashPaymentAttestation(att);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, digest);
        return abi.encodePacked(r, s, v);
    }

    function _build(uint256 amount, bytes32 nonce)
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
        att = QrygentVault.PaymentAttestation({
            requestDigest: vault.computeRequestDigest(req),
            agentId: AGENT_ID,
            mandateId: MANDATE_ID,
            nonce: nonce,
            deadline: block.timestamp + 120
        });
        sig = _sign(att, verifierPk);
    }

    // --- 3. Token Edge Cases ---

    function test_RejectsZeroDepositAndWithdraw() public {
        vm.startPrank(owner);
        vm.expectRevert(QrygentVault.ZeroAmount.selector);
        vault.deposit(address(token), 0);

        vm.expectRevert(QrygentVault.ZeroAmount.selector);
        vault.withdraw(address(token), 0);
        vm.stopPrank();
    }

    function test_ReturnFalseTokenRevertsViaSafeERC20() public {
        ReturnFalseERC20 rt = new ReturnFalseERC20();
        rt.mint(owner, 1_000 * UNIT);
        bytes32 mId = keccak256("RET_FALSE_M");
        bytes32 nonce = keccak256("RET_FALSE_N");
        address[] memory r = new address[](1);
        r[0] = recipient;

        vm.startPrank(owner);
        rt.approve(address(vault), type(uint256).max);
        vault.deposit(address(rt), 500 * UNIT);
        vault.createMandate(mId, AGENT_ID, address(rt), r, 200 * UNIT, 500 * UNIT, block.timestamp + 1 days);
        vm.stopPrank();

        rt.setReturnFalse(true);
        QrygentVault.PaymentRequest memory req = QrygentVault.PaymentRequest({
            chainId: block.chainid,
            vault: address(vault),
            agentId: AGENT_ID,
            keyId: KEY_ID,
            mandateId: mId,
            token: address(rt),
            recipient: recipient,
            amount: 100 * UNIT,
            nonce: nonce,
            deadline: block.timestamp + 300
        });
        QrygentVault.PaymentAttestation memory att = QrygentVault.PaymentAttestation({
            requestDigest: vault.computeRequestDigest(req),
            agentId: AGENT_ID,
            mandateId: mId,
            nonce: nonce,
            deadline: block.timestamp + 120
        });
        bytes memory sig = _sign(att, verifierPk);

        vm.expectRevert(abi.encodeWithSelector(SafeERC20.SafeERC20FailedOperation.selector, address(rt)));
        vault.executePayment(req, att, sig);
        assertEq(rt.balanceOf(recipient), 0);
        assertEq(rt.balanceOf(address(vault)), 500 * UNIT);
        assertEq(vault.vaultBalances(address(rt)), 500 * UNIT);
        QrygentVault.Mandate memory m = vault.getMandate(mId);
        assertEq(m.spent, 0);
        assertFalse(vault.usedNonces(AGENT_ID, nonce));
        assertFalse(vault.usedDigests(vault.computeRequestDigest(req)));
    }

    function test_NoReturnDataTokenWorksWithSafeERC20() public {
        NoReturnDataERC20 nrd = new NoReturnDataERC20();
        nrd.mint(owner, 1_000 * UNIT);
        bytes32 mId = keccak256("NRD_M");
        bytes32 nonce = keccak256("NRD_N");
        address[] memory r = new address[](1);
        r[0] = recipient;

        vm.startPrank(owner);
        nrd.approve(address(vault), type(uint256).max);
        vault.deposit(address(nrd), 500 * UNIT);
        vault.createMandate(mId, AGENT_ID, address(nrd), r, 200 * UNIT, 500 * UNIT, block.timestamp + 1 days);
        vm.stopPrank();

        QrygentVault.PaymentRequest memory req = QrygentVault.PaymentRequest({
            chainId: block.chainid,
            vault: address(vault),
            agentId: AGENT_ID,
            keyId: KEY_ID,
            mandateId: mId,
            token: address(nrd),
            recipient: recipient,
            amount: 150 * UNIT,
            nonce: nonce,
            deadline: block.timestamp + 300
        });
        QrygentVault.PaymentAttestation memory att = QrygentVault.PaymentAttestation({
            requestDigest: vault.computeRequestDigest(req),
            agentId: AGENT_ID,
            mandateId: mId,
            nonce: nonce,
            deadline: block.timestamp + 120
        });
        vault.executePayment(req, att, _sign(att, verifierPk));
        assertEq(nrd.balanceOf(recipient), 150 * UNIT);
        assertEq(vault.vaultBalances(address(nrd)), 350 * UNIT);
    }

    function test_FeeOnTransferOutgoingPaymentDebitsRequestedAmount() public {
        FeeTokenOut ft = new FeeTokenOut();
        ft.mint(owner, 1_000 * UNIT);
        bytes32 mId = keccak256("FEE_OUT_M");
        bytes32 nonce = keccak256("FEE_OUT_N");
        address[] memory r = new address[](1);
        r[0] = recipient;

        vm.startPrank(owner);
        ft.approve(address(vault), type(uint256).max);
        vault.deposit(address(ft), 500 * UNIT);
        vault.createMandate(mId, AGENT_ID, address(ft), r, 200 * UNIT, 500 * UNIT, block.timestamp + 1 days);
        vm.stopPrank();

        QrygentVault.PaymentRequest memory req = QrygentVault.PaymentRequest({
            chainId: block.chainid,
            vault: address(vault),
            agentId: AGENT_ID,
            keyId: KEY_ID,
            mandateId: mId,
            token: address(ft),
            recipient: recipient,
            amount: 100 * UNIT,
            nonce: nonce,
            deadline: block.timestamp + 300
        });
        QrygentVault.PaymentAttestation memory att = QrygentVault.PaymentAttestation({
            requestDigest: vault.computeRequestDigest(req),
            agentId: AGENT_ID,
            mandateId: mId,
            nonce: nonce,
            deadline: block.timestamp + 120
        });
        vault.executePayment(req, att, _sign(att, verifierPk));

        // Vault debits req.amount (100); recipient receives 95 due to 5% fee
        assertEq(vault.vaultBalances(address(ft)), 400 * UNIT);
        assertEq(ft.balanceOf(recipient), 95 * UNIT);
        assertEq(ft.balanceOf(address(vault)), 400 * UNIT);
        QrygentVault.Mandate memory m = vault.getMandate(mId);
        assertEq(m.spent, 100 * UNIT);
    }

    function test_RecoverExcessRevertsWhenActualBelowAccounted() public {
        FeeTokenOut ft = new FeeTokenOut();
        ft.mint(owner, 1_000 * UNIT);
        vm.startPrank(owner);
        ft.approve(address(vault), type(uint256).max);
        vault.deposit(address(ft), 500 * UNIT);
        vm.stopPrank();

        // Burn 100 from vault to simulate actual < accounted
        vm.prank(address(vault));
        ft.transfer(address(0xdead), 100 * UNIT);

        vm.prank(owner);
        vm.expectRevert(QrygentVault.NoExcessBalance.selector);
        vault.recoverExcessToken(address(ft), owner);
    }

    // --- 4. Mandate Management Edge Cases ---

    function test_MandateManagementEdgeCases() public {
        address[] memory r = new address[](1);
        r[0] = recipient;
        address[] memory empty = new address[](0);

        vm.startPrank(owner);

        // Duplicate mandate
        vm.expectRevert(QrygentVault.MandateAlreadyExists.selector);
        vault.createMandate(MANDATE_ID, AGENT_ID, address(token), r, 500 * UNIT, 1_000 * UNIT, block.timestamp + 1 days);

        // Zero maxPerPayment
        vm.expectRevert(QrygentVault.InvalidMandateConfig.selector);
        vault.createMandate(
            keccak256("ZERO_CAP"), AGENT_ID, address(token), r, 0, 1_000 * UNIT, block.timestamp + 1 days
        );

        // Zero totalBudget
        vm.expectRevert(QrygentVault.InvalidMandateConfig.selector);
        vault.createMandate(
            keccak256("ZERO_BUDGET"), AGENT_ID, address(token), r, 100 * UNIT, 0, block.timestamp + 1 days
        );

        // Expiry equal to or earlier than block.timestamp
        vm.expectRevert(QrygentVault.InvalidMandateConfig.selector);
        vault.createMandate(keccak256("EXP_EQ"), AGENT_ID, address(token), r, 100 * UNIT, 1_000 * UNIT, block.timestamp);
        vm.expectRevert(QrygentVault.InvalidMandateConfig.selector);
        vault.createMandate(
            keccak256("EXP_PAST"), AGENT_ID, address(token), r, 100 * UNIT, 1_000 * UNIT, block.timestamp - 1
        );

        // Updating mandate with expired timestamp
        vm.expectRevert(QrygentVault.InvalidMandateConfig.selector);
        vault.updateMandate(MANDATE_ID, 500 * UNIT, 1_000 * UNIT, block.timestamp, empty, empty);

        // Zero agentId
        vm.expectRevert(QrygentVault.InvalidMandateConfig.selector);
        vault.createMandate(
            keccak256("ZERO_AGENT"), bytes32(0), address(token), r, 100 * UNIT, 1_000 * UNIT, block.timestamp + 1 days
        );

        // Zero recipient
        address[] memory zeroR = new address[](1);
        zeroR[0] = address(0);
        vm.expectRevert(QrygentVault.ZeroAddress.selector);
        vault.createMandate(
            keccak256("ZERO_RECIP"), AGENT_ID, address(token), zeroR, 100 * UNIT, 1_000 * UNIT, block.timestamp + 1 days
        );

        // Updating nonexistent mandate
        vm.expectRevert(QrygentVault.MandateNotFound.selector);
        vault.updateMandate(keccak256("MISSING"), 100 * UNIT, 200 * UNIT, block.timestamp + 1 days, empty, empty);

        // Add and remove same recipient in one update (removal runs last)
        vault.updateMandate(MANDATE_ID, 500 * UNIT, 1_000 * UNIT, block.timestamp + 1 days, r, r);
        assertFalse(vault.isRecipientAllowed(MANDATE_ID, recipient));

        // Re-add already approved & remove unapproved recipient
        vault.updateMandate(MANDATE_ID, 500 * UNIT, 1_000 * UNIT, block.timestamp + 1 days, r, empty);
        assertTrue(vault.isRecipientAllowed(MANDATE_ID, recipient));
        address[] memory unapproved = new address[](1);
        unapproved[0] = address(0x8888);
        vault.updateMandate(MANDATE_ID, 500 * UNIT, 1_000 * UNIT, block.timestamp + 1 days, r, unapproved);
        assertFalse(vault.isRecipientAllowed(MANDATE_ID, address(0x8888)));
        vm.stopPrank();

        // Execute 200 * UNIT, then try setting totalBudget < spent (100 < 200)
        (QrygentVault.PaymentRequest memory req, QrygentVault.PaymentAttestation memory att, bytes memory sig) =
            _build(200 * UNIT, keccak256("SPEND_200"));
        vault.executePayment(req, att, sig);

        vm.startPrank(owner);
        vm.expectRevert(QrygentVault.InvalidMandateConfig.selector);
        vault.updateMandate(MANDATE_ID, 100 * UNIT, 100 * UNIT, block.timestamp + 1 days, empty, empty);

        // Revoke twice
        vault.revokeMandate(MANDATE_ID);
        vm.expectRevert(QrygentVault.MandateRevokedError.selector);
        vault.revokeMandate(MANDATE_ID);
        vm.stopPrank();
    }

    // --- 5. Authorization & Signature Edge Cases ---

    function test_AuthorizationAndSignatureEdgeCases() public {
        vm.expectRevert(QrygentVault.ZeroAddress.selector);
        new QrygentVault(owner, address(0));

        vm.prank(owner);
        vm.expectRevert(QrygentVault.ZeroAddress.selector);
        vault.setVerifierSigner(address(0));

        (QrygentVault.PaymentRequest memory req, QrygentVault.PaymentAttestation memory att,) =
            _build(50 * UNIT, keccak256("SIG_EDGE"));

        // Malformed signature length
        vm.expectRevert(abi.encodeWithSelector(ECDSA.ECDSAInvalidSignatureLength.selector, 4));
        vault.executePayment(req, att, hex"12345678");

        // Invalid v value
        bytes32 digest = vault.hashPaymentAttestation(att);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(verifierPk, digest);
        bytes memory badVSig = abi.encodePacked(r, s, uint8(26));
        vm.expectRevert(ECDSA.ECDSAInvalidSignature.selector);
        vault.executePayment(req, att, badVSig);

        // High-s signature malleability (secp256k1n - s)
        uint256 secp256k1N = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141;
        uint256 halfN = 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0;
        if (uint256(s) <= halfN) {
            bytes32 highS = bytes32(secp256k1N - uint256(s));
            uint8 malleableV = v == 27 ? 28 : 27;
            bytes memory malleableSig = abi.encodePacked(r, highS, malleableV);
            vm.expectRevert(abi.encodeWithSelector(ECDSA.ECDSAInvalidSignatureS.selector, highS));
            vault.executePayment(req, att, malleableSig);
        }

        // Wrong EIP-712 domain (signed for another vault address)
        QrygentVault otherVault = new QrygentVault(owner, verifier);
        bytes32 wrongDomainDigest = otherVault.hashPaymentAttestation(att);
        (uint8 v2, bytes32 r2, bytes32 s2) = vm.sign(verifierPk, wrongDomainDigest);
        vm.expectRevert(QrygentVault.InvalidVerifierSignature.selector);
        vault.executePayment(req, att, abi.encodePacked(r2, s2, v2));
    }

    // --- 7. Consecutive Payments & Events ---

    function test_ConsecutivePaymentsAndEvents() public {
        (QrygentVault.PaymentRequest memory r1, QrygentVault.PaymentAttestation memory a1, bytes memory s1) =
            _build(100 * UNIT, keccak256("SEQ_1"));
        vm.expectEmit(true, true, true, true);
        emit QrygentVault.PaymentExecuted(
            MANDATE_ID, AGENT_ID, KEY_ID, address(token), recipient, 100 * UNIT, r1.nonce, a1.requestDigest
        );
        vault.executePayment(r1, a1, s1);

        (QrygentVault.PaymentRequest memory r2, QrygentVault.PaymentAttestation memory a2, bytes memory s2) =
            _build(250 * UNIT, keccak256("SEQ_2"));
        vault.executePayment(r2, a2, s2);

        assertEq(token.balanceOf(recipient), 350 * UNIT);
        assertEq(vault.remainingBudget(MANDATE_ID), 650 * UNIT);
        assertEq(vault.vaultBalances(address(token)), 4_650 * UNIT);
    }

    // --- 6. Fuzz Test ---

    function testFuzz_BoundedPaymentRespectsCaps(uint256 amount, bytes32 nonce) public {
        vm.assume(nonce != bytes32(0));
        amount = bound(amount, 1, 500 * UNIT);

        (QrygentVault.PaymentRequest memory req, QrygentVault.PaymentAttestation memory att, bytes memory sig) =
            _build(amount, nonce);
        vault.executePayment(req, att, sig);

        QrygentVault.Mandate memory m = vault.getMandate(MANDATE_ID);
        assertLe(m.spent, m.totalBudget);
        assertEq(vault.vaultBalances(address(token)), token.balanceOf(address(vault)));
    }
}

contract VaultInvariantHandler is Test {
    QrygentVault public vault;
    StandardToken public token;
    uint256 public verifierPk;
    address public recipient;
    bytes32 public constant AGENT_ID = keccak256("INV_AGENT");
    bytes32 public constant KEY_ID = keccak256("INV_KEY");
    bytes32 public constant MANDATE_ID = keccak256("INV_MANDATE");
    uint256 public nonceCounter;

    constructor(QrygentVault vault_, StandardToken token_, uint256 verifierPk_, address recipient_) {
        vault = vault_;
        token = token_;
        verifierPk = verifierPk_;
        recipient = recipient_;
    }

    function executeBoundedPayment(uint256 rawAmount) external {
        QrygentVault.Mandate memory m = vault.getMandate(MANDATE_ID);
        if (!m.active || block.timestamp >= m.expiry) {
            return;
        }
        uint256 rem = vault.remainingBudget(MANDATE_ID);
        uint256 bal = vault.vaultBalances(address(token));
        uint256 maxAllowed = rem < bal ? rem : bal;
        if (maxAllowed > 500 * 1e6) maxAllowed = 500 * 1e6;
        if (maxAllowed == 0) return;

        uint256 amount = bound(rawAmount, 1, maxAllowed);
        bytes32 nonce = keccak256(abi.encodePacked(++nonceCounter));

        QrygentVault.PaymentRequest memory req = QrygentVault.PaymentRequest({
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
        QrygentVault.PaymentAttestation memory att = QrygentVault.PaymentAttestation({
            requestDigest: vault.computeRequestDigest(req),
            agentId: AGENT_ID,
            mandateId: MANDATE_ID,
            nonce: nonce,
            deadline: block.timestamp + 120
        });
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(verifierPk, vault.hashPaymentAttestation(att));
        vault.executePayment(req, att, abi.encodePacked(r, s, v));
    }
}

contract QrygentVaultInvariantTest is Test {
    QrygentVault internal vault;
    StandardToken internal token;
    VaultInvariantHandler internal handler;

    address internal owner = address(0xA11CE);
    uint256 internal verifierPk = 0xB0B;
    address internal verifier = vm.addr(verifierPk);
    address internal recipient = address(0x3333);

    function setUp() public {
        vm.warp(1_800_000_000);
        vm.startPrank(owner);
        token = new StandardToken();
        vault = new QrygentVault(owner, verifier);
        token.mint(owner, 10_000 * 1e6);
        token.approve(address(vault), type(uint256).max);
        vault.deposit(address(token), 5_000 * 1e6);

        address[] memory r = new address[](1);
        r[0] = recipient;
        vault.createMandate(
            keccak256("INV_MANDATE"),
            keccak256("INV_AGENT"),
            address(token),
            r,
            500 * 1e6,
            2_000 * 1e6,
            block.timestamp + 7 days
        );
        vm.stopPrank();

        handler = new VaultInvariantHandler(vault, token, verifierPk, recipient);
        targetContract(address(handler));
    }

    function invariant_SpentNeverExceedsTotalBudget() public view {
        QrygentVault.Mandate memory m = vault.getMandate(keccak256("INV_MANDATE"));
        assertLe(m.spent, m.totalBudget);
    }

    function invariant_AccountedBalanceMatchesActualBalance() public view {
        assertEq(vault.vaultBalances(address(token)), token.balanceOf(address(vault)));
    }
}

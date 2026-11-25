// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title QrygentVault
 * @notice Programmable ERC-20 payment vault for autonomous agents.
 * @dev Hybrid authorization model:
 *      1. An agent signs a canonical payment request off-chain using ML-DSA-65 (NIST FIPS 204).
 *      2. An off-chain verifier checks the ML-DSA-65 signature and issues a short-lived ECDSA EIP-712 attestation.
 *      3. This contract validates the EIP-712 attestation signer and independently enforces all
 *         mandate limits, recipient allowlists, expiry, revocation, and replay protection.
 *      Note: This contract does NOT perform native ML-DSA verification on-chain.
 */
contract QrygentVault is Ownable2Step, ReentrancyGuard, EIP712 {
    using SafeERC20 for IERC20;

    uint256 public constant PROTOCOL_VERSION = 1;
    bytes32 public constant PAYMENT_REQUEST_DOMAIN_TAG = keccak256("QRYGENT_PAYMENT_REQUEST_V1");
    bytes32 public constant PAYMENT_ATTESTATION_TYPEHASH = keccak256(
        "PaymentAttestation(bytes32 requestDigest,bytes32 agentId,bytes32 mandateId,bytes32 nonce,uint256 deadline)"
    );

    struct PaymentRequest {
        uint256 chainId;
        address vault;
        bytes32 agentId;
        bytes32 keyId;
        bytes32 mandateId;
        address token;
        address recipient;
        uint256 amount;
        bytes32 nonce;
        uint256 deadline;
    }

    struct PaymentAttestation {
        bytes32 requestDigest;
        bytes32 agentId;
        bytes32 mandateId;
        bytes32 nonce;
        uint256 deadline;
    }

    struct Mandate {
        bytes32 mandateId;
        bytes32 agentId;
        address token;
        uint256 maxPerPayment;
        uint256 totalBudget;
        uint256 spent;
        uint256 expiry;
        bool active;
        bool exists;
    }

    address public verifierSigner;

    mapping(address token => uint256 balance) public vaultBalances;
    mapping(bytes32 mandateId => Mandate) private _mandates;
    mapping(bytes32 mandateId => mapping(address recipient => bool)) private _allowedRecipients;
    mapping(bytes32 agentId => mapping(bytes32 nonce => bool)) public usedNonces;
    mapping(bytes32 requestDigest => bool) public usedDigests;

    event VerifierSignerUpdated(address indexed previousVerifier, address indexed newVerifier);
    event Deposited(address indexed owner, address indexed token, uint256 amount);
    event Withdrawn(address indexed owner, address indexed token, uint256 amount);
    event ExcessTokenRecovered(address indexed token, address indexed to, uint256 amount);
    event MandateCreated(
        bytes32 indexed mandateId,
        bytes32 indexed agentId,
        address indexed token,
        uint256 maxPerPayment,
        uint256 totalBudget,
        uint256 expiry
    );
    event MandateUpdated(bytes32 indexed mandateId, uint256 maxPerPayment, uint256 totalBudget, uint256 expiry);
    event MandateRecipientUpdated(bytes32 indexed mandateId, address indexed recipient, bool allowed);
    event MandateRevoked(bytes32 indexed mandateId);
    event PaymentExecuted(
        bytes32 indexed mandateId,
        bytes32 indexed agentId,
        bytes32 keyId,
        address indexed token,
        address recipient,
        uint256 amount,
        bytes32 nonce,
        bytes32 requestDigest
    );

    error ZeroAddress();
    error ZeroAmount();
    error InsufficientVaultBalance();
    error NoExcessBalance();
    error MandateAlreadyExists();
    error MandateNotFound();
    error MandateRevokedError();
    error MandateExpired();
    error InvalidMandateConfig();
    error WrongChain();
    error WrongVault();
    error RequestExpired();
    error AttestationExpired();
    error AttestationDeadlineExceedsRequest();
    error ZeroNonce();
    error NonceAlreadyUsed();
    error DigestAlreadyUsed();
    error DigestMismatch();
    error AttestationBindingMismatch();
    error VerifierNotConfigured();
    error InvalidVerifierSignature();
    error AgentMismatch();
    error TokenMismatch();
    error RecipientNotAllowed();
    error PaymentLimitExceeded();
    error BudgetExceeded();

    constructor(address initialOwner, address initialVerifier) Ownable(initialOwner) EIP712("QrygentVault", "1") {
        if (initialVerifier == address(0)) revert ZeroAddress();
        verifierSigner = initialVerifier;
        emit VerifierSignerUpdated(address(0), initialVerifier);
    }

    /**
     * @notice Rotates the authorized off-chain EIP-712 attestation signer.
     * @dev Verifier has no authority to withdraw funds or modify mandates.
     */
    function setVerifierSigner(address newVerifier) external onlyOwner {
        if (newVerifier == address(0)) revert ZeroAddress();
        address previous = verifierSigner;
        verifierSigner = newVerifier;
        emit VerifierSignerUpdated(previous, newVerifier);
    }

    /**
     * @notice Deposits ERC-20 tokens into the vault.
     */
    function deposit(address token, uint256 amount) external nonReentrant onlyOwner {
        if (token == address(0)) revert ZeroAddress();
        if (amount == 0) revert ZeroAmount();

        uint256 beforeBal = IERC20(token).balanceOf(address(this));
        IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
        uint256 received = IERC20(token).balanceOf(address(this)) - beforeBal;
        if (received == 0) revert ZeroAmount();

        vaultBalances[token] += received;
        emit Deposited(msg.sender, token, received);
    }

    /**
     * @notice Withdraws ERC-20 tokens from the vault to the owner.
     */
    function withdraw(address token, uint256 amount) external nonReentrant onlyOwner {
        if (token == address(0)) revert ZeroAddress();
        if (amount == 0) revert ZeroAmount();
        if (vaultBalances[token] < amount) revert InsufficientVaultBalance();

        vaultBalances[token] -= amount;
        IERC20(token).safeTransfer(msg.sender, amount);
        emit Withdrawn(msg.sender, token, amount);
    }

    /**
     * @notice Recovers ERC-20 tokens sent directly to the vault outside of deposit(),
     *         without touching accounted vaultBalances.
     */
    function recoverExcessToken(address token, address to) external nonReentrant onlyOwner {
        if (token == address(0) || to == address(0)) revert ZeroAddress();
        uint256 currentBalance = IERC20(token).balanceOf(address(this));
        uint256 accounted = vaultBalances[token];
        if (currentBalance <= accounted) revert NoExcessBalance();

        uint256 excess = currentBalance - accounted;
        IERC20(token).safeTransfer(to, excess);
        emit ExcessTokenRecovered(token, to, excess);
    }

    /**
     * @notice Creates a bounded payment mandate for an agent.
     */
    function createMandate(
        bytes32 mandateId,
        bytes32 agentId,
        address token,
        address[] calldata recipients,
        uint256 maxPerPayment,
        uint256 totalBudget,
        uint256 expiry
    ) external onlyOwner {
        if (_mandates[mandateId].exists) revert MandateAlreadyExists();
        if (mandateId == bytes32(0) || agentId == bytes32(0) || token == address(0)) {
            revert InvalidMandateConfig();
        }
        if (maxPerPayment == 0 || totalBudget == 0 || maxPerPayment > totalBudget) {
            revert InvalidMandateConfig();
        }
        if (expiry <= block.timestamp || recipients.length == 0) {
            revert InvalidMandateConfig();
        }

        _mandates[mandateId] = Mandate({
            mandateId: mandateId,
            agentId: agentId,
            token: token,
            maxPerPayment: maxPerPayment,
            totalBudget: totalBudget,
            spent: 0,
            expiry: expiry,
            active: true,
            exists: true
        });

        for (uint256 i = 0; i < recipients.length; ++i) {
            address r = recipients[i];
            if (r == address(0)) revert ZeroAddress();
            _allowedRecipients[mandateId][r] = true;
            emit MandateRecipientUpdated(mandateId, r, true);
        }

        emit MandateCreated(mandateId, agentId, token, maxPerPayment, totalBudget, expiry);
    }

    /**
     * @notice Updates limits, expiry, and recipient allowlist for an existing active mandate.
     */
    function updateMandate(
        bytes32 mandateId,
        uint256 maxPerPayment,
        uint256 totalBudget,
        uint256 expiry,
        address[] calldata addRecipients,
        address[] calldata removeRecipients
    ) external onlyOwner {
        Mandate storage m = _mandates[mandateId];
        if (!m.exists) revert MandateNotFound();
        if (!m.active) revert MandateRevokedError();
        if (maxPerPayment == 0 || totalBudget < m.spent || maxPerPayment > totalBudget) {
            revert InvalidMandateConfig();
        }
        if (expiry <= block.timestamp) revert InvalidMandateConfig();

        m.maxPerPayment = maxPerPayment;
        m.totalBudget = totalBudget;
        m.expiry = expiry;

        for (uint256 i = 0; i < addRecipients.length; ++i) {
            address r = addRecipients[i];
            if (r == address(0)) revert ZeroAddress();
            _allowedRecipients[mandateId][r] = true;
            emit MandateRecipientUpdated(mandateId, r, true);
        }

        for (uint256 i = 0; i < removeRecipients.length; ++i) {
            address r = removeRecipients[i];
            _allowedRecipients[mandateId][r] = false;
            emit MandateRecipientUpdated(mandateId, r, false);
        }

        emit MandateUpdated(mandateId, maxPerPayment, totalBudget, expiry);
    }

    /**
     * @notice Immediately revokes a mandate so no further payments can execute under it.
     */
    function revokeMandate(bytes32 mandateId) external onlyOwner {
        Mandate storage m = _mandates[mandateId];
        if (!m.exists) revert MandateNotFound();
        if (!m.active) revert MandateRevokedError();

        m.active = false;
        emit MandateRevoked(mandateId);
    }

    /**
     * @notice Executes an agent payment after validating the verifier's EIP-712 attestation
     *         and independently enforcing all on-chain mandate constraints.
     */
    function executePayment(PaymentRequest calldata req, PaymentAttestation calldata att, bytes calldata verifierSig)
        external
        nonReentrant
    {
        if (req.chainId != block.chainid) revert WrongChain();
        if (req.vault != address(this)) revert WrongVault();
        if (req.deadline <= block.timestamp) revert RequestExpired();
        if (att.deadline <= block.timestamp) revert AttestationExpired();
        if (att.deadline > req.deadline) revert AttestationDeadlineExceedsRequest();
        if (req.amount == 0) revert ZeroAmount();
        if (req.nonce == bytes32(0)) revert ZeroNonce();
        if (usedNonces[req.agentId][req.nonce]) revert NonceAlreadyUsed();

        bytes32 expectedDigest = computeRequestDigest(req);
        if (att.requestDigest != expectedDigest) revert DigestMismatch();
        if (usedDigests[expectedDigest]) revert DigestAlreadyUsed();
        if (att.agentId != req.agentId || att.mandateId != req.mandateId || att.nonce != req.nonce) {
            revert AttestationBindingMismatch();
        }

        address currentVerifier = verifierSigner;
        if (currentVerifier == address(0)) revert VerifierNotConfigured();

        bytes32 eip712Digest = hashPaymentAttestation(att);
        address recovered = ECDSA.recover(eip712Digest, verifierSig);
        if (recovered != currentVerifier) revert InvalidVerifierSignature();

        Mandate storage m = _mandates[req.mandateId];
        if (!m.exists) revert MandateNotFound();
        if (!m.active) revert MandateRevokedError();
        if (m.expiry <= block.timestamp) revert MandateExpired();
        if (m.agentId != req.agentId) revert AgentMismatch();
        if (m.token != req.token) revert TokenMismatch();
        if (!_allowedRecipients[req.mandateId][req.recipient]) revert RecipientNotAllowed();
        if (req.amount > m.maxPerPayment) revert PaymentLimitExceeded();
        if (req.amount > m.totalBudget - m.spent) revert BudgetExceeded();
        if (vaultBalances[req.token] < req.amount) revert InsufficientVaultBalance();

        // Effects before external token interaction
        usedNonces[req.agentId][req.nonce] = true;
        usedDigests[expectedDigest] = true;
        m.spent += req.amount;
        vaultBalances[req.token] -= req.amount;

        IERC20(req.token).safeTransfer(req.recipient, req.amount);

        emit PaymentExecuted(
            req.mandateId, req.agentId, req.keyId, req.token, req.recipient, req.amount, req.nonce, expectedDigest
        );
    }

    /**
     * @notice Computes the deterministic canonical digest matching pqc-service/src/protocol/canonical.ts.
     */
    function computeRequestDigest(PaymentRequest calldata req) public pure returns (bytes32) {
        return keccak256(
            abi.encode(
                PAYMENT_REQUEST_DOMAIN_TAG,
                PROTOCOL_VERSION,
                req.chainId,
                req.vault,
                req.agentId,
                req.keyId,
                req.mandateId,
                req.token,
                req.recipient,
                req.amount,
                req.nonce,
                req.deadline
            )
        );
    }

    /**
     * @notice Computes the EIP-712 typed-data digest for a PaymentAttestation.
     */
    function hashPaymentAttestation(PaymentAttestation calldata att) public view returns (bytes32) {
        bytes32 structHash = keccak256(
            abi.encode(
                PAYMENT_ATTESTATION_TYPEHASH, att.requestDigest, att.agentId, att.mandateId, att.nonce, att.deadline
            )
        );
        return _hashTypedDataV4(structHash);
    }

    function getMandate(bytes32 mandateId) external view returns (Mandate memory) {
        return _mandates[mandateId];
    }

    function isRecipientAllowed(bytes32 mandateId, address recipient) external view returns (bool) {
        return _allowedRecipients[mandateId][recipient];
    }

    function remainingBudget(bytes32 mandateId) external view returns (uint256) {
        Mandate storage m = _mandates[mandateId];
        if (!m.exists || !m.active || m.expiry <= block.timestamp) return 0;
        return m.totalBudget - m.spent;
    }
}


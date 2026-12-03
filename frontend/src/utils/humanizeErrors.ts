export type EnforcementSource =
  | 'PQC_VERIFIER'
  | 'SMART_CONTRACT'
  | 'WALLET'
  | 'CLIENT';

export interface HumanizedVerdict {
  code: string;
  layer: EnforcementSource;
  title: string;
  plainEnglish: string;
  suggestedAction: string;
  rawDetails: string;
}

interface ErrorDictionaryEntry {
  code: string;
  layer: EnforcementSource;
  title: string;
  plainEnglish: string;
  suggestedAction: string;
}

const ERROR_DICTIONARY: Record<string, ErrorDictionaryEntry> = {
  // --- Deployed QrygentVault.sol custom errors & prompt aliases ---
  RecipientNotAllowed: {
    code: 'RecipientNotAllowed()',
    layer: 'SMART_CONTRACT',
    title: 'Blocked: Unapproved Recipient Address',
    plainEnglish:
      'QrygentVault rejected this payment on-chain because the destination wallet is not on this AI agent’s approved recipient allowlist.',
    suggestedAction:
      'Add the vendor address to the mandate allowlist (as vault owner) or reject this rogue payment request.',
  },
  RecipientNotApproved: {
    code: 'RecipientNotApproved()',
    layer: 'SMART_CONTRACT',
    title: 'Blocked: Unapproved Recipient Address',
    plainEnglish:
      'The destination wallet is not on this AI agent’s approved recipient allowlist, so the smart contract refused to transfer funds.',
    suggestedAction:
      'Verify the recipient address or update the spending mandate allowlist as the vault owner.',
  },
  PaymentLimitExceeded: {
    code: 'PaymentLimitExceeded()',
    layer: 'SMART_CONTRACT',
    title: 'Blocked: Over Single-Payment Cap',
    plainEnglish:
      'This payment exceeds the maximum amount allowed per individual transaction under the agent’s spending rule.',
    suggestedAction:
      'Reduce the payment amount below the per-payment cap, or update the mandate cap as vault owner.',
  },
  ExceedsPerPaymentCap: {
    code: 'ExceedsPerPaymentCap()',
    layer: 'SMART_CONTRACT',
    title: 'Blocked: Over Single-Payment Cap',
    plainEnglish:
      'This payment exceeds the maximum amount allowed per individual transaction under the agent’s spending rule.',
    suggestedAction:
      'Keep individual payments within the per-transaction limit configured in the mandate.',
  },
  BudgetExceeded: {
    code: 'BudgetExceeded()',
    layer: 'SMART_CONTRACT',
    title: 'Blocked: Spending Budget Exhausted',
    plainEnglish:
      'Executing this payment would push total spending past the mandate’s aggregate budget limit.',
    suggestedAction:
      'Inspect remaining mandate budget in Vault & Spending Rules, or issue a new spending rule.',
  },
  ExceedsAggregateBudget: {
    code: 'ExceedsAggregateBudget()',
    layer: 'SMART_CONTRACT',
    title: 'Blocked: Spending Budget Exhausted',
    plainEnglish:
      'Executing this payment would exceed the total cumulative allowance granted to this AI agent.',
    suggestedAction:
      'Increase the mandate budget or create a new spending rule with fresh allowance.',
  },
  NonceAlreadyUsed: {
    code: 'NonceAlreadyUsed()',
    layer: 'SMART_CONTRACT',
    title: 'Blocked: Replay Attack Detected (Used Nonce)',
    plainEnglish:
      'This exact one-time payment nonce was already settled on-chain. Qrygent prevents the same authorization from ever being replayed twice.',
    suggestedAction:
      'Generate a fresh payment request with a brand-new 32-byte random nonce.',
  },
  DigestAlreadyUsed: {
    code: 'DigestAlreadyUsed()',
    layer: 'SMART_CONTRACT',
    title: 'Blocked: Duplicate Payment Digest',
    plainEnglish:
      'This exact canonical payment digest was already executed on-chain and cannot be submitted again.',
    suggestedAction: 'Sign a new payment request with a fresh nonce and deadline.',
  },
  MandateRevokedError: {
    code: 'MandateRevokedError()',
    layer: 'SMART_CONTRACT',
    title: 'Blocked: Spending Rule Was Revoked',
    plainEnglish:
      'The vault owner hit the kill-switch on this spending rule. No further payments can execute under this mandate.',
    suggestedAction: 'Create a new active spending rule if you wish to re-authorize this agent.',
  },
  MandateNotActive: {
    code: 'MandateNotActive()',
    layer: 'SMART_CONTRACT',
    title: 'Blocked: Spending Rule Is Not Active',
    plainEnglish:
      'This spending rule has been revoked or deactivated on-chain, so the vault contract refused the transfer.',
    suggestedAction: 'Select an active mandate or create a new spending rule.',
  },
  MandateNotFound: {
    code: 'MandateNotFound()',
    layer: 'SMART_CONTRACT',
    title: 'Blocked: Spending Rule Not Found On-Chain',
    plainEnglish:
      'No spending mandate with this ID exists on QrygentVault. Every on-chain payment requires a pre-created owner mandate.',
    suggestedAction: 'Create an on-chain mandate in Vault & Spending Rules and use its exact Mandate ID.',
  },
  MandateExpired: {
    code: 'MandateExpired()',
    layer: 'SMART_CONTRACT',
    title: 'Blocked: Spending Rule Expired',
    plainEnglish:
      'This AI agent’s spending rule has passed its on-chain expiry timestamp and is no longer valid.',
    suggestedAction: 'Create a new spending rule with a future expiry date.',
  },
  RequestExpired: {
    code: 'RequestExpired()',
    layer: 'SMART_CONTRACT',
    title: 'Blocked: Payment Request Deadline Passed',
    plainEnglish:
      'The agent’s signed payment instruction expired before it reached the blockchain.',
    suggestedAction: 'Sign a fresh payment request with a new future deadline.',
  },
  AttestationExpired: {
    code: 'AttestationExpired()',
    layer: 'SMART_CONTRACT',
    title: 'Blocked: Verifier Pass Expired (120s TTL)',
    plainEnglish:
      'The short-lived EIP-712 verifier attestation expired before on-chain settlement. Short TTLs limit replay exposure.',
    suggestedAction: 'Re-verify the payment request to issue a fresh 120-second attestation.',
  },
  InvalidVerifierSignature: {
    code: 'InvalidVerifierSignature()',
    layer: 'SMART_CONTRACT',
    title: 'Blocked: Unauthorized Verifier Attestation',
    plainEnglish:
      'The ECDSA EIP-712 attestation was not signed by the contract’s authorized verifierSigner address.',
    suggestedAction:
      'Ensure pqc-service uses the VERIFIER_ATTESTATION_PRIVATE_KEY matching QrygentVault.verifierSigner().',
  },
  UnauthorizedVerifier: {
    code: 'UnauthorizedVerifier()',
    layer: 'SMART_CONTRACT',
    title: 'Blocked: Unauthorized Verifier Attestation',
    plainEnglish:
      'The smart contract rejected this attestation because its signer does not match the authorized verifier address.',
    suggestedAction: 'Check System Diagnostics to verify verifierSigner alignment.',
  },
  InsufficientVaultBalance: {
    code: 'InsufficientVaultBalance()',
    layer: 'SMART_CONTRACT',
    title: 'Blocked: Insufficient Vault Liquidity',
    plainEnglish:
      'QrygentVault does not currently hold enough deposited tokens to cover this transfer.',
    suggestedAction: 'Deposit additional tUSD8 into QrygentVault from the owner wallet.',
  },
  OwnableUnauthorizedAccount: {
    code: 'OwnableUnauthorizedAccount',
    layer: 'SMART_CONTRACT',
    title: 'Blocked: Vault Owner Wallet Required',
    plainEnglish:
      'Only the contract owner wallet can deposit, withdraw, or manage spending mandates on this deployed QrygentVault.',
    suggestedAction:
      'Connect the vault owner wallet shown on the Vault page, or ask the contract owner to transfer ownership.',
  },
  AgentMismatch: {
    code: 'AgentMismatch()',
    layer: 'SMART_CONTRACT',
    title: 'Blocked: Agent Does Not Own This Mandate',
    plainEnglish:
      'The AI agent signing this payment does not match the Agent ID bound to this spending mandate.',
    suggestedAction: 'Sign using the agent key bound to this mandate, or create a mandate for this agent.',
  },
  TokenMismatch: {
    code: 'TokenMismatch()',
    layer: 'SMART_CONTRACT',
    title: 'Blocked: Wrong Token for Mandate',
    plainEnglish:
      'This spending mandate is locked to a different ERC-20 token address than the one requested.',
    suggestedAction: 'Ensure the payment request uses the configured tUSD8 token address.',
  },
  PubKeyHashMismatch: {
    code: 'PubKeyHashMismatch()',
    layer: 'SMART_CONTRACT',
    title: 'Blocked: Agent Public Key Mismatch',
    plainEnglish:
      'The agent’s ML-DSA-65 public key fingerprint does not match the authorized key bound to this agent identity.',
    suggestedAction: 'Re-register or rotate the agent’s ML-DSA-65 public key in Agent ID Cards.',
  },
  WrongChain: {
    code: 'WrongChain()',
    layer: 'SMART_CONTRACT',
    title: 'Blocked: Wrong Blockchain Network',
    plainEnglish:
      'This payment request was signed for a different chain ID than QDay Aevum Testnet (44005).',
    suggestedAction: 'Sign the payment request with chainId 44005.',
  },
  WrongVault: {
    code: 'WrongVault()',
    layer: 'SMART_CONTRACT',
    title: 'Blocked: Wrong Vault Contract Address',
    plainEnglish:
      'This payment request is bound to a different vault contract address (cross-vault replay protection).',
    suggestedAction: 'Sign the request targeting the active QrygentVault address.',
  },

  // --- Layer 1 PQC Verifier (docs/API.md) error codes ---
  INVALID_SIGNATURE: {
    code: 'INVALID_SIGNATURE',
    layer: 'PQC_VERIFIER',
    title: 'Attack Defeated: ML-DSA-65 Signature Invalid or Tampered',
    plainEnglish:
      'The off-chain post-quantum verifier mathematically rejected this 3,309-byte ML-DSA-65 signature. Either a payment field (amount or recipient) was altered after signing, or the signature was forged.',
    suggestedAction:
      'Zero EIP-712 attestation was issued. Incident logged in Security & Benchmarks.',
  },
  NONCE_ALREADY_USED: {
    code: 'NONCE_ALREADY_USED',
    layer: 'PQC_VERIFIER',
    title: 'Attack Defeated: Payment Replay Blocked',
    plainEnglish:
      'This exact one-time payment nonce was already verified earlier. Qrygent refused to authorize the same instruction twice.',
    suggestedAction: 'Generate a new payment request with a fresh random nonce.',
  },
  REVOKED_KEY: {
    code: 'REVOKED_KEY',
    layer: 'PQC_VERIFIER',
    title: 'Kill-Switch Enforced: Agent Key Revoked',
    plainEnglish:
      'This AI agent’s ML-DSA-65 key was revoked by the owner and can no longer authorize payments.',
    suggestedAction: 'Rotate or register a new ML-DSA-65 key in Agent ID Cards.',
  },
  UNKNOWN_AGENT: {
    code: 'UNKNOWN_AGENT',
    layer: 'PQC_VERIFIER',
    title: 'Blocked: Unregistered AI Agent',
    plainEnglish:
      'The PQC Verifier has no registered ML-DSA-65 public key for this Agent ID.',
    suggestedAction: 'Register the agent’s public key in Agent ID Cards first.',
  },
  UNKNOWN_KEY: {
    code: 'UNKNOWN_KEY',
    layer: 'PQC_VERIFIER',
    title: 'Blocked: Unknown Key ID',
    plainEnglish:
      'The keyId inside this payment envelope does not match the agent’s active registered ML-DSA-65 key.',
    suggestedAction: 'Verify the keyId or rotate keys in Agent ID Cards.',
  },
  REQUEST_EXPIRED: {
    code: 'REQUEST_EXPIRED',
    layer: 'PQC_VERIFIER',
    title: 'Blocked: Stale Payment Request',
    plainEnglish: 'This signed payment request passed its expiry deadline before verification.',
    suggestedAction: 'Sign a new payment request with a future deadline.',
  },
  RECIPIENT_NOT_ALLOWED: {
    code: 'RECIPIENT_NOT_ALLOWED',
    layer: 'PQC_VERIFIER',
    title: 'Blocked: Unapproved Recipient',
    plainEnglish: 'The requested recipient address is outside the mandate allowlist.',
    suggestedAction: 'Use an approved recipient address configured on the mandate.',
  },
  PAYMENT_LIMIT_EXCEEDED: {
    code: 'PAYMENT_LIMIT_EXCEEDED',
    layer: 'PQC_VERIFIER',
    title: 'Blocked: Over Per-Payment Limit',
    plainEnglish: 'The requested transfer exceeds the single-payment cap for this mandate.',
    suggestedAction: 'Lower the transfer amount below the mandate cap.',
  },
  BUDGET_EXCEEDED: {
    code: 'BUDGET_EXCEEDED',
    layer: 'PQC_VERIFIER',
    title: 'Blocked: Mandate Budget Exceeded',
    plainEnglish: 'The requested transfer exceeds the remaining aggregate allowance.',
    suggestedAction: 'Check remaining budget or issue a new spending rule.',
  },
  VERIFIER_UNAVAILABLE: {
    code: 'VERIFIER_UNAVAILABLE',
    layer: 'PQC_VERIFIER',
    title: 'Verifier Attestation Key Not Configured',
    plainEnglish:
      'The PQC Verifier is online, but VERIFIER_ATTESTATION_PRIVATE_KEY is not configured in pqc-service/.env, so it cannot sign EIP-712 attestations yet.',
    suggestedAction:
      'Set VERIFIER_ATTESTATION_PRIVATE_KEY in pqc-service/.env matching QrygentVault.verifierSigner().',
  },
};

/**
 * Translates raw viem/Solidity revert messages, MetaMask rejections, or pqc-service
 * error codes into a plain-English verdict while preserving raw technical details
 * for the collapsible proof inspector.
 */
export function humanizeError(
  input: string | Error | { code?: string; message: string },
  explicitLayer?: EnforcementSource,
): HumanizedVerdict {
  const explicitCode =
    typeof input === 'object' && !(input instanceof Error) ? input.code : undefined;
  const rawMessage =
    typeof input === 'string'
      ? input
      : input instanceof Error
        ? input.message
        : input.message;

  // 1. Exact code match
  if (explicitCode && ERROR_DICTIONARY[explicitCode]) {
    const match = ERROR_DICTIONARY[explicitCode];
    return {
      ...match,
      rawDetails: rawMessage || explicitCode,
    };
  }

  // 2. Substring match against known Solidity custom errors & PQC codes
  for (const [key, entry] of Object.entries(ERROR_DICTIONARY)) {
    if (rawMessage.includes(key)) {
      return {
        ...entry,
        rawDetails: rawMessage,
      };
    }
  }

  // 3. Common wallet UX errors (MetaMask user rejection / unauthorized origin)
  const lower = rawMessage.toLowerCase();
  if (lower.includes('user rejected') || lower.includes('user denied')) {
    return {
      code: 'WALLET_REJECTED',
      layer: 'WALLET',
      title: 'Wallet Signature Canceled',
      plainEnglish: 'You declined the signature or transaction prompt in your wallet.',
      suggestedAction: 'Click the button again whenever you are ready to approve in MetaMask.',
      rawDetails: rawMessage,
    };
  }

  if (lower.includes('not been authorized')) {
    return {
      code: 'ORIGIN_UNAUTHORIZED',
      layer: 'WALLET',
      title: 'Wallet Needs Re-Authorization',
      plainEnglish:
        'Your browser wallet has not granted account permissions to this site yet.',
      suggestedAction:
        'Click Disconnect in the sidebar, then click Connect EVM Wallet and approve MetaMask.',
      rawDetails: rawMessage,
    };
  }

  // 4. Honest fallback preserving full raw message
  return {
    code: explicitCode ?? 'EXECUTION_BLOCKED',
    layer: explicitLayer ?? 'SMART_CONTRACT',
    title:
      explicitLayer === 'PQC_VERIFIER'
        ? 'Blocked by PQC Verifier'
        : 'Transaction Blocked or Reverted',
    plainEnglish:
      rawMessage.length > 220
        ? `${rawMessage.slice(0, 217)}…`
        : rawMessage || 'The operation was rejected.',
    suggestedAction: 'Open the raw cryptographic proof drawer below to inspect the full revert trace.',
    rawDetails: rawMessage,
  };
}


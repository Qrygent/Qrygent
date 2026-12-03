import { describe, expect, it } from 'vitest';
import { humanizeError } from '../utils/humanizeErrors';

describe('humanizeError plain-English Solidity & PQC verdict translator', () => {
  it('translates deployed QrygentVault.sol custom errors into clear plain English', () => {
    const recipient = humanizeError(
      'Execution reverted with custom error RecipientNotAllowed()',
    );
    expect(recipient.layer).toBe('SMART_CONTRACT');
    expect(recipient.code).toBe('RecipientNotAllowed()');
    expect(recipient.title).toMatch(/Unapproved Recipient/i);

    const cap = humanizeError('Error: PaymentLimitExceeded()');
    expect(cap.code).toBe('PaymentLimitExceeded()');
    expect(cap.title).toMatch(/Single-Payment Cap/i);

    const owner = humanizeError(
      'OwnableUnauthorizedAccount(0xc78d9777d663A56DeEA50F30A07FEC14c94c6848)',
    );
    expect(owner.code).toBe('OwnableUnauthorizedAccount');
    expect(owner.title).toMatch(/Vault Owner Wallet Required/i);
  });

  it('translates prompt error aliases and Layer 1 PQC verifier rejection codes', () => {
    const alias = humanizeError('ExceedsPerPaymentCap');
    expect(alias.code).toBe('ExceedsPerPaymentCap()');
    expect(alias.layer).toBe('SMART_CONTRACT');

    const pubHash = humanizeError('PubKeyHashMismatch');
    expect(pubHash.code).toBe('PubKeyHashMismatch()');

    const pqcSig = humanizeError({
      code: 'INVALID_SIGNATURE',
      message: 'ML-DSA-65 verification failed',
    });
    expect(pqcSig.layer).toBe('PQC_VERIFIER');
    expect(pqcSig.title).toMatch(/ML-DSA-65 Signature Invalid/i);

    const replay = humanizeError({
      code: 'NONCE_ALREADY_USED',
      message: 'Nonce was already consumed',
    });
    expect(replay.layer).toBe('PQC_VERIFIER');
    expect(replay.title).toMatch(/Replay Blocked/i);
  });

  it('handles MetaMask user rejection cleanly while preserving raw details', () => {
    const rejected = humanizeError(new Error('User rejected the request.'));
    expect(rejected.layer).toBe('WALLET');
    expect(rejected.code).toBe('WALLET_REJECTED');
    expect(rejected.rawDetails).toContain('User rejected');
  });
});


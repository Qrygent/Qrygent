import { describe, expect, it } from 'vitest';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa';
import { hexToBytes, type Hex } from 'viem';
import {
  computeCanonicalRequestDigestBrowser,
  generateBrowserMldsa65Agent,
  ML_DSA_65_PUBLIC_KEY_BYTES,
  ML_DSA_65_SECRET_KEY_BYTES,
  ML_DSA_65_SIGNATURE_BYTES,
  PAYMENT_REQUEST_DOMAIN_TAG,
  signPaymentWithSessionAgent,
} from '../services/pqcVerifier/browserAgentSimulator';

describe('Browser ML-DSA-65 Test Agent Simulator (Real NIST FIPS 204 Parity)', () => {
  it('matches docs/CANONICAL_TEST_VECTOR.json domain tag and request digest byte-for-byte', () => {
    expect(PAYMENT_REQUEST_DOMAIN_TAG).toBe(
      '0x437be1336bb36dd507609eaf604d4fa56252c0f11c9538df95b6f448b7b304bd',
    );

    const digest = computeCanonicalRequestDigestBrowser(
      {
        chainId: '11155111',
        vault: '0x2222222222222222222222222222222222222222',
        agentId: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        keyId: '0x1111111111111111111111111111111111111111111111111111111111111111',
        mandateId: '0xcccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc',
        token: '0x1111111111111111111111111111111111111111',
        recipient: '0x3333333333333333333333333333333333333333',
        amount: '250000000',
        nonce: '0x0101010101010101010101010101010101010101010101010101010101010101',
        deadline: 1800000300,
      },
      '1',
    );

    expect(digest).toBe('0x47bf2521e0383322710c58910654ae992c2c97db3ac137818092e065276d6a89');
  });

  it('generates real FIPS 204 ML-DSA-65 keys, signs valid envelopes, and fails verification when tampered or corrupted', async () => {
    const agent = await generateBrowserMldsa65Agent('Demo Treasury Bot');
    const pubBytes = hexToBytes(agent.publicKeyHex);

    expect(pubBytes.length).toBe(ML_DSA_65_PUBLIC_KEY_BYTES);
    expect(agent.secretKey.length).toBe(ML_DSA_65_SECRET_KEY_BYTES);
    expect(agent.publicKeyFingerprint).toMatch(/^sha256:[0-9a-f]{64}$/);

    const baseParams = {
      chainId: '44005',
      vault: '0x22e3CF5439069D808dB3FbDA773A42AfDc641656' as const,
      mandateId: `0x${'ab'.repeat(32)}` as Hex,
      token: '0x456569838f1d43009A91ebA4263147Afd7233483' as const,
      recipient: '0xc78d9777d663A56DeEA50F30A07FEC14c94c6848' as const,
      amountBaseUnits: '100000',
    };

    // 1. Valid real ML-DSA-65 signature
    const valid = signPaymentWithSessionAgent(agent, { ...baseParams, tamperMode: 'none' });
    const validSigBytes = hexToBytes(valid.envelope.signature as Hex);
    expect(validSigBytes.length).toBe(ML_DSA_65_SIGNATURE_BYTES);
    const validRecomputedDigest = computeCanonicalRequestDigestBrowser(valid.envelope.request, '1');
    expect(ml_dsa65.verify(pubBytes, hexToBytes(validRecomputedDigest), validSigBytes)).toBe(true);

    // 2. Tampered amount after signing -> MUST fail ML-DSA-65 verification
    const tampered = signPaymentWithSessionAgent(agent, {
      ...baseParams,
      tamperMode: 'tamper-amount',
    });
    expect(tampered.envelope.request.amount).not.toBe('100000');
    const tamperedDigest = computeCanonicalRequestDigestBrowser(tampered.envelope.request, '1');
    expect(
      ml_dsa65.verify(
        pubBytes,
        hexToBytes(tamperedDigest),
        hexToBytes(tampered.envelope.signature as Hex),
      ),
    ).toBe(false);

    // 3. Corrupted signature -> MUST fail ML-DSA-65 verification
    const corrupted = signPaymentWithSessionAgent(agent, {
      ...baseParams,
      tamperMode: 'corrupt-signature',
    });
    const corruptedDigest = computeCanonicalRequestDigestBrowser(corrupted.envelope.request, '1');
    expect(
      ml_dsa65.verify(
        pubBytes,
        hexToBytes(corruptedDigest),
        hexToBytes(corrupted.envelope.signature as Hex),
      ),
    ).toBe(false);
  });
});


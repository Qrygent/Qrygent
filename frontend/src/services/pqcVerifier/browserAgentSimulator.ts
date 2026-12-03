import { ml_dsa65 } from '@noble/post-quantum/ml-dsa';
import {
  bytesToHex,
  encodeAbiParameters,
  getAddress,
  hexToBytes,
  keccak256,
  toHex,
  type Address,
  type Hex,
} from 'viem';
import type { CanonicalPaymentRequest, PaymentVerificationEnvelope } from '../../domain/types';

export const PROTOCOL_VERSION = '1';
export const PAYMENT_REQUEST_DOMAIN_TAG: Hex = keccak256(toHex('QRYGENT_PAYMENT_REQUEST_V1'));
export const ML_DSA_65_PUBLIC_KEY_BYTES = 1952;
export const ML_DSA_65_SIGNATURE_BYTES = 3309;
export const ML_DSA_65_SECRET_KEY_BYTES = 4032;

/**
 * Ephemeral in-memory testnet agent identity for interactive browser demos.
 * Secret keys NEVER leave JS memory, are NEVER saved to localStorage/cookies,
 * and are wiped automatically on refresh or manual clear.
 */
export interface SessionTestAgent {
  label: string;
  agentId: Hex;
  keyId: Hex;
  publicKeyHex: Hex;
  publicKeyFingerprint: string;
  secretKey: Uint8Array;
  registeredOwner?: Address;
  keygenMs: number;
  createdAt: number;
}

export type BrowserTamperMode = 'none' | 'tamper-amount' | 'corrupt-signature';

export interface SignedBrowserEnvelopeResult {
  envelope: PaymentVerificationEnvelope;
  requestDigest: Hex;
  signMs: number;
  signatureBytes: number;
  tamperMode: BrowserTamperMode;
}

function randomBytes32Hex(): Hex {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

async function computeSha256Fingerprint(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `sha256:${hex}`;
}

/**
 * Exact byte-for-byte mirror of `pqc-service/src/protocol/canonical.ts`
 * and Solidity `QrygentVault.computeRequestDigest()`.
 */
export function computeCanonicalRequestDigestBrowser(
  request: CanonicalPaymentRequest,
  protocolVersion: string = PROTOCOL_VERSION,
): Hex {
  const encoded = encodeAbiParameters(
    [
      { name: 'domainTag', type: 'bytes32' },
      { name: 'protocolVersion', type: 'uint256' },
      { name: 'chainId', type: 'uint256' },
      { name: 'vault', type: 'address' },
      { name: 'agentId', type: 'bytes32' },
      { name: 'keyId', type: 'bytes32' },
      { name: 'mandateId', type: 'bytes32' },
      { name: 'token', type: 'address' },
      { name: 'recipient', type: 'address' },
      { name: 'amount', type: 'uint256' },
      { name: 'nonce', type: 'bytes32' },
      { name: 'deadline', type: 'uint256' },
    ],
    [
      PAYMENT_REQUEST_DOMAIN_TAG,
      BigInt(protocolVersion),
      BigInt(request.chainId),
      getAddress(request.vault),
      request.agentId,
      request.keyId,
      request.mandateId,
      getAddress(request.token),
      getAddress(request.recipient),
      BigInt(request.amount),
      request.nonce,
      BigInt(request.deadline),
    ],
  );
  return keccak256(encoded);
}

/**
 * Generates a real NIST FIPS 204 ML-DSA-65 keypair using `@noble/post-quantum`.
 */
export async function generateBrowserMldsa65Agent(
  label: string,
  options?: { agentId?: Hex; keyId?: Hex },
): Promise<SessionTestAgent> {
  const seed = new Uint8Array(32);
  crypto.getRandomValues(seed);

  const startedAt = performance.now();
  const { publicKey, secretKey } = ml_dsa65.keygen(seed);
  const keygenMs = Math.max(0.1, Number((performance.now() - startedAt).toFixed(2)));

  if (publicKey.length !== ML_DSA_65_PUBLIC_KEY_BYTES) {
    throw new Error(`Unexpected ML-DSA-65 public key length: ${publicKey.length}`);
  }
  if (secretKey.length !== ML_DSA_65_SECRET_KEY_BYTES) {
    throw new Error(`Unexpected ML-DSA-65 secret key length: ${secretKey.length}`);
  }

  const publicKeyFingerprint = await computeSha256Fingerprint(publicKey);

  return {
    label: label.trim() || 'Testnet AI Agent',
    agentId: (options?.agentId ?? randomBytes32Hex()).toLowerCase() as Hex,
    keyId: (options?.keyId ?? randomBytes32Hex()).toLowerCase() as Hex,
    publicKeyHex: bytesToHex(publicKey),
    publicKeyFingerprint,
    secretKey,
    keygenMs,
    createdAt: Math.floor(Date.now() / 1000),
  };
}

/**
 * Signs a real canonical payment request with the session agent's ML-DSA-65 private key.
 * Optionally applies deterministic negative-test tampering AFTER signing to prove Layer 1
 * catches amount manipulation or corrupted signatures fail-closed.
 */
export function signPaymentWithSessionAgent(
  agent: SessionTestAgent,
  params: {
    chainId: string;
    vault: Address;
    mandateId: Hex;
    token: Address;
    recipient: Address;
    amountBaseUnits: string;
    ttlSeconds?: number;
    nonce?: Hex;
    tamperMode?: BrowserTamperMode;
  },
): SignedBrowserEnvelopeResult {
  const ttlSeconds = params.ttlSeconds ?? 300;
  const nonce = (params.nonce ?? randomBytes32Hex()).toLowerCase() as Hex;
  const deadline = Math.floor(Date.now() / 1000) + ttlSeconds;
  const tamperMode = params.tamperMode ?? 'none';

  const originalRequest: CanonicalPaymentRequest = {
    chainId: params.chainId,
    vault: getAddress(params.vault),
    agentId: agent.agentId,
    keyId: agent.keyId,
    mandateId: params.mandateId.toLowerCase() as Hex,
    token: getAddress(params.token),
    recipient: getAddress(params.recipient),
    amount: params.amountBaseUnits,
    nonce,
    deadline,
  };

  const requestDigest = computeCanonicalRequestDigestBrowser(originalRequest, PROTOCOL_VERSION);
  const digestBytes = hexToBytes(requestDigest);

  const startedAt = performance.now();
  const rawSig = ml_dsa65.sign(agent.secretKey, digestBytes);
  const signMs = Math.max(0.1, Number((performance.now() - startedAt).toFixed(2)));

  let finalSignatureBytes = rawSig;
  const outgoingRequest: CanonicalPaymentRequest = { ...originalRequest };

  if (tamperMode === 'tamper-amount') {
    // Mutate amount AFTER signing (+10 tUSD8 / +10_000_000 base units) so signature fails verification
    const originalAmt = BigInt(originalRequest.amount);
    outgoingRequest.amount = (originalAmt + 10_000_000n).toString();
  } else if (tamperMode === 'corrupt-signature') {
    const mutated = new Uint8Array(rawSig);
    mutated[0] = (mutated[0] ?? 0) ^ 0xff;
    finalSignatureBytes = mutated;
  }

  return {
    envelope: {
      protocolVersion: PROTOCOL_VERSION,
      request: outgoingRequest,
      signature: bytesToHex(finalSignatureBytes),
    },
    requestDigest,
    signMs,
    signatureBytes: finalSignatureBytes.length,
    tamperMode,
  };
}

// ---------------------------------------------------------------------------
// In-Memory Ephemeral Session Store (never persisted to disk/localStorage)
// ---------------------------------------------------------------------------

let sessionAgents: SessionTestAgent[] = [];
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) {
    listener();
  }
}

export function getSessionTestAgents(): SessionTestAgent[] {
  return sessionAgents;
}

export function saveSessionTestAgent(agent: SessionTestAgent): void {
  sessionAgents = [agent, ...sessionAgents.filter((a) => a.agentId !== agent.agentId)];
  notify();
}

export function removeSessionTestAgent(agentId: Hex): void {
  sessionAgents = sessionAgents.filter((a) => a.agentId !== agentId);
  notify();
}

export function clearSessionTestAgents(): void {
  sessionAgents = [];
  notify();
}

export function subscribeSessionTestAgents(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}


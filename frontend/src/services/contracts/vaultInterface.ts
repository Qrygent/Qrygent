import { createPublicClient, http, type Address, type Hex } from 'viem';
import { targetChain } from '../../config/chain';
import { envConfig } from '../../config/env';
import type {
  MandateRecord,
  MandateStatus,
  PaymentRecord,
  SecurityEvent,
  ServiceResult,
} from '../../domain/types';
import { ERC20_ABI } from './erc20';
import { QRYGENT_VAULT_ABI } from './qrygentVaultAbi';

export { QRYGENT_VAULT_ABI };

export const VAULT_CONTRACT_INTEGRATION = {
  abiReady: true,
  abiStatus: 'FROZEN_V1_1' as const,
  expectedCapabilities: [
    'deposit(address token, uint256 amount)',
    'withdraw(address token, uint256 amount)',
    'createMandate(...) / updateMandate(...) / revokeMandate(bytes32 mandateId)',
    'executePayment(PaymentRequest req, PaymentAttestation att, bytes verifierSig)',
    'Events: Deposited, Withdrawn, MandateCreated, MandateRevoked, PaymentExecuted',
  ],
  owner: 'Smart Contract / Blockchain Lead',
};

export interface VaultSummaryData {
  totalBalance: bigint;
  totalSpent: bigint;
  committedBudget: bigint;
  availableBudget: bigint;
  tokenSymbol: string;
  tokenDecimals: number;
  activeMandateCount: number;
  ownerAddress?: Address;
  verifierSigner?: string;
}

export function getVaultContractBlocker(): {
  reason: string;
  missing: string[];
  owner: string;
} {
  const missing: string[] = [];
  if (!envConfig.chainId) missing.push('VITE_CHAIN_ID');
  if (!envConfig.rpcUrl) missing.push('VITE_RPC_URL');
  if (!envConfig.tokenAddress) missing.push('VITE_TOKEN_ADDRESS');
  if (!envConfig.vaultAddress) missing.push('VITE_VAULT_ADDRESS');

  return {
    reason:
      'Qrygent Vault testnet configuration is incomplete. Populate VITE_CHAIN_ID, VITE_RPC_URL, VITE_TOKEN_ADDRESS, and VITE_VAULT_ADDRESS in .env.',
    missing,
    owner: VAULT_CONTRACT_INTEGRATION.owner,
  };
}

function getPublicClient() {
  if (
    !envConfig.capabilities.hasVaultConfig ||
    !envConfig.rpcUrl ||
    !envConfig.vaultAddress ||
    !targetChain
  ) {
    return null;
  }
  return createPublicClient({
    chain: targetChain,
    transport: http(envConfig.rpcUrl),
  });
}

async function readTokenMeta(
  client: NonNullable<ReturnType<typeof getPublicClient>>,
  token: Address,
): Promise<{ symbol: string; decimals: number }> {
  const [symbol, decimals] = await Promise.all([
    client
      .readContract({ abi: ERC20_ABI, address: token, functionName: 'symbol' })
      .catch(() => 'TOKEN'),
    client
      .readContract({ abi: ERC20_ABI, address: token, functionName: 'decimals' })
      .catch(() => 18),
  ]);
  return { symbol, decimals: Number(decimals) };
}

export async function fetchVaultSummary(): Promise<ServiceResult<VaultSummaryData>> {
  const client = getPublicClient();
  if (!client || !envConfig.vaultAddress || !envConfig.tokenAddress) {
    return { status: 'unconfigured', ...getVaultContractBlocker() };
  }

  try {
    const [totalBalance, ownerAddress, verifierSigner, meta, mandatesRes] = await Promise.all([
      client.readContract({
        abi: QRYGENT_VAULT_ABI,
        address: envConfig.vaultAddress,
        functionName: 'vaultBalances',
        args: [envConfig.tokenAddress],
      }),
      client.readContract({
        abi: QRYGENT_VAULT_ABI,
        address: envConfig.vaultAddress,
        functionName: 'owner',
      }),
      client.readContract({
        abi: QRYGENT_VAULT_ABI,
        address: envConfig.vaultAddress,
        functionName: 'verifierSigner',
      }),
      readTokenMeta(client, envConfig.tokenAddress),
      fetchOnChainMandates(),
    ]);

    const mandates = mandatesRes.status === 'ready' ? mandatesRes.data : [];
    const activeMandates = mandates.filter((m) => m.status === 'active');
    const totalSpent = mandates.reduce((acc, m) => acc + m.spentAmount, 0n);
    const committedBudget = activeMandates.reduce(
      (acc, m) => acc + (m.aggregateBudget > m.spentAmount ? m.aggregateBudget - m.spentAmount : 0n),
      0n,
    );
    const availableBudget = totalBalance > committedBudget ? totalBalance - committedBudget : 0n;

    return {
      status: 'ready',
      data: {
        totalBalance,
        totalSpent,
        committedBudget,
        availableBudget,
        tokenSymbol: meta.symbol,
        tokenDecimals: meta.decimals,
        activeMandateCount: activeMandates.length,
        ownerAddress,
        verifierSigner,
      },
    };
  } catch (err) {
    return {
      status: 'error',
      message: err instanceof Error ? err.message : 'Failed to read QrygentVault summary.',
    };
  }
}

export async function fetchOnChainMandates(): Promise<ServiceResult<MandateRecord[]>> {
  const client = getPublicClient();
  if (!client || !envConfig.vaultAddress || !envConfig.tokenAddress) {
    return { status: 'unconfigured', ...getVaultContractBlocker() };
  }

  try {
    const [ownerAddr, meta, createdLogs, recipientLogs] = await Promise.all([
      client.readContract({
        abi: QRYGENT_VAULT_ABI,
        address: envConfig.vaultAddress,
        functionName: 'owner',
      }),
      readTokenMeta(client, envConfig.tokenAddress),
      client.getContractEvents({
        address: envConfig.vaultAddress,
        abi: QRYGENT_VAULT_ABI,
        eventName: 'MandateCreated',
        fromBlock: 0n,
      }),
      client.getContractEvents({
        address: envConfig.vaultAddress,
        abi: QRYGENT_VAULT_ABI,
        eventName: 'MandateRecipientUpdated',
        fromBlock: 0n,
      }),
    ]);

    const recipientsByMandate = new Map<string, Set<Address>>();
    for (const log of recipientLogs) {
      const mId = log.args.mandateId;
      const recipient = log.args.recipient;
      if (!mId || !recipient) continue;
      const set = recipientsByMandate.get(mId) ?? new Set<Address>();
      if (log.args.allowed) {
        set.add(recipient);
      } else {
        set.delete(recipient);
      }
      recipientsByMandate.set(mId, set);
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const records: MandateRecord[] = await Promise.all(
      createdLogs.map(async (log) => {
        const mandateId = log.args.mandateId as Hex;
        const m = await client.readContract({
          abi: QRYGENT_VAULT_ABI,
          address: envConfig.vaultAddress!,
          functionName: 'getMandate',
          args: [mandateId],
        });

        let status: MandateStatus = 'active';
        if (!m.active) status = 'revoked';
        else if (Number(m.expiry) <= nowSec) status = 'expired';
        else if (m.spent >= m.totalBudget) status = 'exhausted';

        return {
          mandateId: m.mandateId,
          owner: ownerAddr,
          agentId: m.agentId,
          token: m.token,
          tokenSymbol: meta.symbol,
          tokenDecimals: meta.decimals,
          approvedRecipients: Array.from(recipientsByMandate.get(mandateId) ?? []),
          maxPerPayment: m.maxPerPayment,
          aggregateBudget: m.totalBudget,
          spentAmount: m.spent,
          expiry: Number(m.expiry),
          status,
        };
      }),
    );

    return { status: 'ready', data: records.reverse() };
  } catch (err) {
    return {
      status: 'error',
      message: err instanceof Error ? err.message : 'Failed to fetch on-chain mandates.',
    };
  }
}

export async function fetchOnChainPayments(): Promise<ServiceResult<PaymentRecord[]>> {
  const client = getPublicClient();
  if (!client || !envConfig.vaultAddress || !envConfig.tokenAddress) {
    return { status: 'unconfigured', ...getVaultContractBlocker() };
  }

  try {
    const [meta, logs, verifierSigner] = await Promise.all([
      readTokenMeta(client, envConfig.tokenAddress),
      client.getContractEvents({
        address: envConfig.vaultAddress,
        abi: QRYGENT_VAULT_ABI,
        eventName: 'PaymentExecuted',
        fromBlock: 0n,
      }),
      client.readContract({
        abi: QRYGENT_VAULT_ABI,
        address: envConfig.vaultAddress,
        functionName: 'verifierSigner',
      }),
    ]);

    const records: PaymentRecord[] = logs
      .map((log) => ({
        id: `${log.transactionHash ?? '0x'}-${log.logIndex ?? 0}`,
        mandateId: log.args.mandateId ?? '0x',
        agentId: log.args.agentId ?? '0x',
        keyId: log.args.keyId ?? '0x',
        token: (log.args.token ?? envConfig.tokenAddress!) as Address,
        tokenSymbol: meta.symbol,
        tokenDecimals: meta.decimals,
        recipient: (log.args.recipient ?? '0x0000000000000000000000000000000000000000') as Address,
        amount: log.args.amount ?? 0n,
        nonce: log.args.nonce ?? '0x',
        timestamp: Math.floor(Date.now() / 1000),
        algorithm: 'ML-DSA-65' as const,
        pqcVerificationStatus: 'verified' as const,
        eip712Verifier: verifierSigner,
        executionStatus: 'settled' as const,
        txHash: log.transactionHash ?? undefined,
      }))
      .reverse();

    return { status: 'ready', data: records };
  } catch (err) {
    return {
      status: 'error',
      message: err instanceof Error ? err.message : 'Failed to fetch on-chain payments.',
    };
  }
}

export async function fetchOnChainSecurityEvents(): Promise<ServiceResult<SecurityEvent[]>> {
  const client = getPublicClient();
  if (!client || !envConfig.vaultAddress) {
    return { status: 'unconfigured', ...getVaultContractBlocker() };
  }

  try {
    const [revokedLogs, verifierLogs, paymentLogs] = await Promise.all([
      client.getContractEvents({
        address: envConfig.vaultAddress,
        abi: QRYGENT_VAULT_ABI,
        eventName: 'MandateRevoked',
        fromBlock: 0n,
      }),
      client.getContractEvents({
        address: envConfig.vaultAddress,
        abi: QRYGENT_VAULT_ABI,
        eventName: 'VerifierSignerUpdated',
        fromBlock: 0n,
      }),
      client.getContractEvents({
        address: envConfig.vaultAddress,
        abi: QRYGENT_VAULT_ABI,
        eventName: 'PaymentExecuted',
        fromBlock: 0n,
      }),
    ]);

    const now = Math.floor(Date.now() / 1000);
    const events: SecurityEvent[] = [
      ...revokedLogs.map((l) => ({
        id: `sc-rev-${l.transactionHash}-${l.logIndex}`,
        timestamp: now,
        layer: 'SMART_CONTRACT' as const,
        code: 'MANDATE_REVOKED',
        summary: `Mandate ${String(l.args.mandateId).slice(0, 12)}… revoked on-chain.`,
        mandateId: l.args.mandateId,
        txHash: l.transactionHash ?? undefined,
        severity: 'high' as const,
      })),
      ...verifierLogs.map((l) => ({
        id: `sc-ver-${l.transactionHash}-${l.logIndex}`,
        timestamp: now,
        layer: 'SMART_CONTRACT' as const,
        code: 'VERIFIER_UPDATED',
        summary: `Authorized EIP-712 verifier rotated to ${l.args.newVerifier}.`,
        txHash: l.transactionHash ?? undefined,
        severity: 'medium' as const,
      })),
      ...paymentLogs.map((l) => ({
        id: `sc-pay-${l.transactionHash}-${l.logIndex}`,
        timestamp: now,
        layer: 'SMART_CONTRACT' as const,
        code: 'PAYMENT_EXECUTED',
        summary: `On-chain mandate enforcement passed and transferred ${l.args.amount?.toString() ?? '0'} base units.`,
        agentId: l.args.agentId,
        mandateId: l.args.mandateId,
        txHash: l.transactionHash ?? undefined,
        severity: 'info' as const,
      })),
    ];

    return { status: 'ready', data: events };
  } catch (err) {
    return {
      status: 'error',
      message: err instanceof Error ? err.message : 'Failed to fetch on-chain security events.',
    };
  }
}

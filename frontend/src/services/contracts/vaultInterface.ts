import {
  createPublicClient,
  decodeEventLog,
  getAddress,
  http,
  isAddress,
  type Address,
  type Hex,
} from 'viem';
import { targetChain } from '../../config/chain';
import { envConfig } from '../../config/env';
import type {
  MandateRecord,
  MandateStatus,
  PaymentRecord,
  SecurityEvent,
  ServiceResult,
} from '../../domain/types';
import { getActiveVaultAddress } from './activeVaultStore';
import { ERC20_ABI } from './erc20';
import { QRYGENT_VAULT_ABI } from './qrygentVaultAbi';
import { QRYGENT_VAULT_FACTORY_ABI } from './qrygentVaultFactoryAbi';

export { QRYGENT_VAULT_ABI, QRYGENT_VAULT_FACTORY_ABI };

const ACTIVE_VAULT_STORAGE_KEY = 'qrygent:activeVault';
const VAULT_CHANGED_EVENT = 'qrygent:vault-changed';

export function getActiveVaultAddress(): Address | null {
  if (typeof window !== 'undefined') {
    try {
      const stored = window.localStorage.getItem(ACTIVE_VAULT_STORAGE_KEY);
      if (stored && isAddress(stored)) {
        return getAddress(stored);
      }
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }
  return envConfig.vaultAddress;
}

export function setActiveVaultAddress(address: Address | null) {
  if (typeof window !== 'undefined') {
    try {
      if (address && isAddress(address)) {
        window.localStorage.setItem(ACTIVE_VAULT_STORAGE_KEY, getAddress(address));
      } else {
        window.localStorage.removeItem(ACTIVE_VAULT_STORAGE_KEY);
      }
      window.dispatchEvent(new Event(VAULT_CHANGED_EVENT));
    } catch {
      // Ignore storage errors
    }
  }
}

export function subscribeActiveVault(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(VAULT_CHANGED_EVENT, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(VAULT_CHANGED_EVENT, listener);
    window.removeEventListener('storage', listener);
  };
}

/**
 * QDay Aevum RPC enforces a strict 1,000-block max range per eth_getLogs call.
 * We query Blockscout's Explorer Logs API first (full history from block 0 in 1 call),
 * and fall back to safe 950-block RPC chunks if the Explorer API is unavailable.
 */
const MAX_RPC_LOG_BLOCK_RANGE = 950n;
const FALLBACK_RPC_CHUNK_COUNT = 10;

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
  allVaultsTotalBalance: bigint;
  allVaultsCount: number;
  totalSpent: bigint;
  committedBudget: bigint;
  availableBudget: bigint;
  tokenSymbol: string;
  tokenDecimals: number;
  activeMandateCount: number;
  ownerAddress?: Address;
  pendingOwner?: Address;
  verifierSigner?: string;
}

interface DecodedVaultEvent {
  eventName: string;
  args: Record<string, unknown>;
  transactionHash?: Hex;
  logIndex: number;
  timestamp: number;
}

interface ExplorerLogItem {
  data?: string;
  topics?: Array<string | null>;
  transactionHash?: string;
  logIndex?: string;
  timeStamp?: string;
}

interface ExplorerLogsResponse {
  status?: string;
  message?: string;
  result?: ExplorerLogItem[] | string;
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
  if (!getActiveVaultAddress()) {
    missing.push(envConfig.factoryAddress ? 'Deploy Personal Vault (or VITE_VAULT_ADDRESS)' : 'VITE_VAULT_ADDRESS');
  }

  return {
    reason:
      'Qrygent Vault testnet configuration is incomplete. Populate VITE_CHAIN_ID, VITE_RPC_URL, VITE_TOKEN_ADDRESS, and VITE_VAULT_ADDRESS (or VITE_FACTORY_ADDRESS) in .env.',
    missing,
    owner: VAULT_CONTRACT_INTEGRATION.owner,
  };
}

function getPublicClient() {
  const vaultAddress = getActiveVaultAddress();
  if (!envConfig.capabilities.hasChainConfig || !envConfig.rpcUrl || !vaultAddress || !targetChain) {
    return null;
  }
  return createPublicClient({
    chain: targetChain,
    transport: http(envConfig.rpcUrl),
  });
}

export async function fetchAllKnownVaultAddresses(
  client: NonNullable<ReturnType<typeof getPublicClient>>,
): Promise<Address[]> {
  const set = new Set<string>();
  const ordered: Address[] = [];
  const add = (addr: Address | null | undefined) => {
    if (!addr) return;
    const lower = addr.toLowerCase();
    if (!set.has(lower)) {
      set.add(lower);
      ordered.push(getAddress(addr));
    }
  };

  add(envConfig.vaultAddress);
  add(getActiveVaultAddress());

  if (envConfig.factoryAddress) {
    try {
      const count = await client.readContract({
        abi: QRYGENT_VAULT_FACTORY_ABI,
        address: envConfig.factoryAddress,
        functionName: 'totalVaults',
      });
      const total = Number(count);
      if (total > 0) {
        const addrs = await Promise.all(
          Array.from({ length: total }, (_, i) =>
            client.readContract({
              abi: QRYGENT_VAULT_FACTORY_ABI,
              address: envConfig.factoryAddress!,
              functionName: 'allVaults',
              args: [BigInt(i)],
            }),
          ),
        );
        for (const a of addrs) add(a);
      }
    } catch {
      // Fall back to known addresses if factory read fails
    }
  }

  return ordered;
}

export async function fetchUserVaults(owner: Address): Promise<Address[]> {
  if (!envConfig.factoryAddress || !envConfig.rpcUrl || !targetChain) return [];
  try {
    const client = createPublicClient({
      chain: targetChain,
      transport: http(envConfig.rpcUrl),
    });
    const vaults = await client.readContract({
      abi: QRYGENT_VAULT_FACTORY_ABI,
      address: envConfig.factoryAddress,
      functionName: 'getVaults',
      args: [owner],
    });
    return [...vaults];
  } catch {
    return [];
  }
}

function parseHexOrDecNumber(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  try {
    return Number(BigInt(value));
  } catch {
    return fallback;
  }
}

function tryDecodeVaultLog(
  data: Hex,
  topics: Array<string | null | undefined>,
  meta: { transactionHash?: Hex; logIndex: number; timestamp: number },
): DecodedVaultEvent | null {
  const cleanTopics = topics.filter(
    (t): t is Hex => typeof t === 'string' && t.startsWith('0x'),
  );
  if (cleanTopics.length === 0) return null;

  try {
    const decoded = decodeEventLog({
      abi: QRYGENT_VAULT_ABI,
      data,
      topics: cleanTopics as [Hex, ...Hex[]],
      strict: false,
    });
    return {
      eventName: decoded.eventName,
      args: (decoded.args ?? {}) as Record<string, unknown>,
      transactionHash: meta.transactionHash,
      logIndex: meta.logIndex,
      timestamp: meta.timestamp,
    };
  } catch {
    // Skip events outside QRYGENT_VAULT_ABI (e.g. OpenZeppelin OwnershipTransferred)
    return null;
  }
}

/**
 * Primary log reader: Blockscout / Etherscan-compatible Explorer API.
 * Fetches complete contract event history from block 0 in 1 call (bypasses RPC 1,000-block cap).
 */
async function fetchVaultEventsFromExplorer(
  vaultAddress: Address,
): Promise<DecodedVaultEvent[] | null> {
  if (!envConfig.explorerUrl) return null;

  const url = `${envConfig.explorerUrl}/api?module=logs&action=getLogs&address=${vaultAddress}&fromBlock=0&toBlock=latest`;
  try {
    const res = await fetch(url, { headers: { accept: 'application/json' } });
    if (!res.ok) return null;
    const payload = (await res.json()) as ExplorerLogsResponse;

    // Blockscout returns result: [] with message: "No records found" when empty
    if (!Array.isArray(payload.result)) {
      return null;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const decodedEvents: DecodedVaultEvent[] = [];

    for (const raw of payload.result) {
      const data = (raw.data && raw.data.startsWith('0x') ? raw.data : '0x') as Hex;
      const decoded = tryDecodeVaultLog(data, raw.topics ?? [], {
        transactionHash:
          raw.transactionHash && raw.transactionHash.startsWith('0x')
            ? (raw.transactionHash as Hex)
            : undefined,
        logIndex: parseHexOrDecNumber(raw.logIndex, 0),
        timestamp: parseHexOrDecNumber(raw.timeStamp, nowSec),
      });
      if (decoded) {
        decodedEvents.push(decoded);
      }
    }

    return decodedEvents;
  } catch {
    return null;
  }
}

/**
 * Fallback log reader: Safe chunked eth_getLogs strictly <= 950 blocks per request.
 */
async function fetchVaultEventsChunkedRpc(
  client: NonNullable<ReturnType<typeof getPublicClient>>,
  vaultAddress: Address,
): Promise<DecodedVaultEvent[]> {
  const latestBlock = await client.getBlockNumber();
  const windows: Array<{ fromBlock: bigint; toBlock: bigint }> = [];

  let cursor = latestBlock;
  for (let i = 0; i < FALLBACK_RPC_CHUNK_COUNT && cursor >= 0n; i++) {
    const fromBlock =
      cursor > MAX_RPC_LOG_BLOCK_RANGE ? cursor - MAX_RPC_LOG_BLOCK_RANGE : 0n;
    windows.push({ fromBlock, toBlock: cursor });
    if (fromBlock === 0n) break;
    cursor = fromBlock - 1n;
  }

  const chunkResults = await Promise.all(
    windows.reverse().map(({ fromBlock, toBlock }) =>
      client.getLogs({
        address: vaultAddress,
        fromBlock,
        toBlock,
      }),
    ),
  );

  const nowSec = Math.floor(Date.now() / 1000);
  const decodedEvents: DecodedVaultEvent[] = [];

  for (const chunk of chunkResults) {
    for (const log of chunk) {
      const decoded = tryDecodeVaultLog(log.data, log.topics, {
        transactionHash: log.transactionHash ?? undefined,
        logIndex: Number(log.logIndex ?? 0),
        timestamp: nowSec,
      });
      if (decoded) {
        decodedEvents.push(decoded);
      }
    }
  }

  return decodedEvents;
}

async function fetchAllVaultEvents(
  client: NonNullable<ReturnType<typeof getPublicClient>>,
  vaultAddress: Address,
): Promise<DecodedVaultEvent[]> {
  const fromExplorer = await fetchVaultEventsFromExplorer(vaultAddress);
  if (fromExplorer !== null) {
    return fromExplorer;
  }
  return fetchVaultEventsChunkedRpc(client, vaultAddress);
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
  const vaultAddress = getActiveVaultAddress();
  if (!client || !vaultAddress || !envConfig.tokenAddress) {
    return { status: 'unconfigured', ...getVaultContractBlocker() };
  }

  try {
    const [totalBalance, ownerAddress, pendingOwner, verifierSigner, meta, mandatesRes, allVaultAddrs] =
      await Promise.all([
        client.readContract({
          abi: QRYGENT_VAULT_ABI,
          address: vaultAddress,
          functionName: 'vaultBalances',
          args: [envConfig.tokenAddress],
        }),
        client.readContract({
          abi: QRYGENT_VAULT_ABI,
          address: vaultAddress,
          functionName: 'owner',
        }),
        client
          .readContract({
            abi: QRYGENT_VAULT_ABI,
            address: vaultAddress,
            functionName: 'pendingOwner',
          })
          .catch(() => undefined),
        client.readContract({
          abi: QRYGENT_VAULT_ABI,
          address: vaultAddress,
          functionName: 'verifierSigner',
        }),
        readTokenMeta(client, envConfig.tokenAddress),
        fetchOnChainMandates(),
        fetchAllKnownVaultAddresses(client),
      ]);

    const perVaultBalances = await Promise.all(
      allVaultAddrs.map((addr) =>
        client
          .readContract({
            abi: QRYGENT_VAULT_ABI,
            address: addr,
            functionName: 'vaultBalances',
            args: [envConfig.tokenAddress!],
          })
          .catch(() => 0n),
      ),
    );
    const allVaultsTotalBalance = perVaultBalances.reduce((acc, b) => acc + b, 0n);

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
        allVaultsTotalBalance,
        allVaultsCount: allVaultAddrs.length,
        totalSpent,
        committedBudget,
        availableBudget,
        tokenSymbol: meta.symbol,
        tokenDecimals: meta.decimals,
        activeMandateCount: activeMandates.length,
        ownerAddress,
        pendingOwner,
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
  const vaultAddress = getActiveVaultAddress();
  if (!client || !vaultAddress || !envConfig.tokenAddress) {
    return { status: 'unconfigured', ...getVaultContractBlocker() };
  }

  try {
    const [ownerAddr, meta, allEvents] = await Promise.all([
      client.readContract({
        abi: QRYGENT_VAULT_ABI,
        address: vaultAddress,
        functionName: 'owner',
      }),
      readTokenMeta(client, envConfig.tokenAddress),
      fetchAllVaultEvents(client, vaultAddress),
    ]);

    const createdLogs = allEvents.filter((e) => e.eventName === 'MandateCreated');
    const recipientLogs = allEvents.filter((e) => e.eventName === 'MandateRecipientUpdated');

    const recipientsByMandate = new Map<string, Set<Address>>();
    for (const log of recipientLogs) {
      const mId = log.args.mandateId as string | undefined;
      const recipient = log.args.recipient as Address | undefined;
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
          address: vaultAddress,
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
  const vaultAddress = getActiveVaultAddress();
  if (!client || !vaultAddress || !envConfig.tokenAddress) {
    return { status: 'unconfigured', ...getVaultContractBlocker() };
  }

  try {
    const [meta, allEvents, verifierSigner] = await Promise.all([
      readTokenMeta(client, envConfig.tokenAddress),
      fetchAllVaultEvents(client, vaultAddress),
      client.readContract({
        abi: QRYGENT_VAULT_ABI,
        address: vaultAddress,
        functionName: 'verifierSigner',
      }),
    ]);

    const paymentLogs = allEvents.filter((e) => e.eventName === 'PaymentExecuted');

    const records: PaymentRecord[] = paymentLogs
      .map((log) => ({
        id: `${log.transactionHash ?? '0x'}-${log.logIndex}`,
        mandateId: (log.args.mandateId as string | undefined) ?? '0x',
        agentId: (log.args.agentId as string | undefined) ?? '0x',
        keyId: (log.args.keyId as string | undefined) ?? '0x',
        token: ((log.args.token as Address | undefined) ?? envConfig.tokenAddress!) as Address,
        tokenSymbol: meta.symbol,
        tokenDecimals: meta.decimals,
        recipient: ((log.args.recipient as Address | undefined) ??
          '0x0000000000000000000000000000000000000000') as Address,
        amount: (log.args.amount as bigint | undefined) ?? 0n,
        nonce: (log.args.nonce as string | undefined) ?? '0x',
        timestamp: log.timestamp,
        algorithm: 'ML-DSA-65' as const,
        pqcVerificationStatus: 'verified' as const,
        eip712Verifier: verifierSigner,
        executionStatus: 'settled' as const,
        txHash: log.transactionHash,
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
  const vaultAddress = getActiveVaultAddress();
  if (!client || !vaultAddress) {
    return { status: 'unconfigured', ...getVaultContractBlocker() };
  }

  try {
    const allEvents = await fetchAllVaultEvents(client, vaultAddress);
    const revokedLogs = allEvents.filter((e) => e.eventName === 'MandateRevoked');
    const verifierLogs = allEvents.filter((e) => e.eventName === 'VerifierSignerUpdated');
    const paymentLogs = allEvents.filter((e) => e.eventName === 'PaymentExecuted');

    const events: SecurityEvent[] = [
      ...revokedLogs.map((l) => ({
        id: `sc-rev-${l.transactionHash ?? '0x'}-${l.logIndex}`,
        timestamp: l.timestamp,
        layer: 'SMART_CONTRACT' as const,
        code: 'MANDATE_REVOKED',
        summary: `Mandate ${String(l.args.mandateId ?? '').slice(0, 12)}… revoked on-chain.`,
        mandateId: l.args.mandateId as string | undefined,
        txHash: l.transactionHash,
        severity: 'high' as const,
      })),
      ...verifierLogs.map((l) => ({
        id: `sc-ver-${l.transactionHash ?? '0x'}-${l.logIndex}`,
        timestamp: l.timestamp,
        layer: 'SMART_CONTRACT' as const,
        code: 'VERIFIER_UPDATED',
        summary: `Authorized EIP-712 verifier rotated to ${String(l.args.newVerifier ?? '')}.`,
        txHash: l.transactionHash,
        severity: 'medium' as const,
      })),
      ...paymentLogs.map((l) => ({
        id: `sc-pay-${l.transactionHash ?? '0x'}-${l.logIndex}`,
        timestamp: l.timestamp,
        layer: 'SMART_CONTRACT' as const,
        code: 'PAYMENT_EXECUTED',
        summary: `On-chain mandate enforcement passed and transferred ${String(l.args.amount ?? '0')} base units.`,
        agentId: l.args.agentId as string | undefined,
        mandateId: l.args.mandateId as string | undefined,
        txHash: l.transactionHash,
        severity: 'info' as const,
      })),
    ].sort((a, b) => b.timestamp - a.timestamp);

    return { status: 'ready', data: events };
  } catch (err) {
    return {
      status: 'error',
      message: err instanceof Error ? err.message : 'Failed to fetch on-chain security events.',
    };
  }
}

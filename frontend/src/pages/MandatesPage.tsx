import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getAddress, isAddress, keccak256, toHex, type Address, type Hex } from 'viem';
import { usePublicClient, useWriteContract } from 'wagmi';
import { Ban, CheckCircle2, ExternalLink, Lock, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { buildExplorerTxUrl } from '../config/chain';
import { envConfig } from '../config/env';
import {
  formatBaseUnits,
  formatCountdown,
  parseDecimalToBaseUnits,
  truncateHex,
} from '../domain/units';
import type { MandateRecord } from '../domain/types';
import {
  useActiveVaultAddress,
  useAgents,
  useMandates,
  useVaultSummary,
  useWalletNetwork,
} from '../hooks/useQrygentData';
import {
  QRYGENT_VAULT_ABI,
  VAULT_CONTRACT_INTEGRATION,
} from '../services/contracts/vaultInterface';
import { FactoryVaultBanner } from '../components/vault/FactoryVaultBanner';
import {
  ErrorAlert,
  LedgerCard,
  SectionHeader,
  UnavailableIntegrationCard,
  ZoneBadge,
} from '../components/primitives/AtelierPrimitives';
import { HumanizedVerdictCard } from '../components/primitives/HumanizedVerdictCard';

const BYTES32_RE = /^0x[0-9a-fA-F]{64}$/;

export function MandateBudgetRuler({ mandate }: { mandate: MandateRecord }) {
  const remaining =
    mandate.aggregateBudget > mandate.spentAmount
      ? mandate.aggregateBudget - mandate.spentAmount
      : 0n;
  const spentPct =
    mandate.aggregateBudget > 0n
      ? Number((mandate.spentAmount * 10000n) / mandate.aggregateBudget) / 100
      : 0;
  const capPct =
    mandate.aggregateBudget > 0n
      ? Math.min(100, Number((mandate.maxPerPayment * 10000n) / mandate.aggregateBudget) / 100)
      : 0;

  return (
    <div className="space-y-2">
      <div className="h-3 w-full bg-[#ECEAE3] border border-[#141412]/20 relative overflow-hidden">
        <div
          className="h-full bg-[#141412] transition-all"
          style={{ width: `${Math.min(100, spentPct)}%` }}
        />
        <div
          className="absolute top-0 bottom-0 border-l-2 border-dashed border-[#2B59C3]"
          style={{ left: `${capPct}%` }}
          title={`Per-payment cap (${capPct.toFixed(1)}% of aggregate budget)`}
        />
      </div>
      <div className="flex flex-wrap justify-between gap-2 font-mono text-[11px] text-[#5F5E56]">
        <span>
          Spent: {formatBaseUnits(mandate.spentAmount, mandate.tokenDecimals)}{' '}
          {mandate.tokenSymbol} ({spentPct.toFixed(1)}%)
        </span>
        <span>
          Remaining: {formatBaseUnits(remaining, mandate.tokenDecimals)} /{' '}
          {formatBaseUnits(mandate.aggregateBudget, mandate.tokenDecimals)} {mandate.tokenSymbol}
        </span>
        <span>{formatCountdown(mandate.expiry)}</span>
      </div>
    </div>
  );
}

export interface MandateDraftValidation {
  mandateId: Hex;
  agentId: Hex;
  recipients: Address[];
  maxPerPaymentBase: bigint;
  aggregateBudgetBase: bigint;
  expiryUnix: number;
}

export function MandatesPage() {
  const qc = useQueryClient();
  const wallet = useWalletNetwork();
  const activeVaultAddress = useActiveVaultAddress();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();
  const mandatesQuery = useMandates();
  const agentsQuery = useAgents();
  const vaultQuery = useVaultSummary();

  const vaultOwner =
    vaultQuery.data?.status === 'ready' ? vaultQuery.data.data.ownerAddress ?? null : null;
  const isVaultOwner = Boolean(
    wallet.address && vaultOwner && wallet.address.toLowerCase() === vaultOwner.toLowerCase(),
  );
  const isNotVaultOwner = Boolean(wallet.isConnected && vaultOwner && !isVaultOwner);

  const registeredAgents =
    agentsQuery.data?.status === 'ready'
      ? agentsQuery.data.data.filter((a) => a.keyStatus === 'active')
      : [];

  const canExecuteOnChain = Boolean(
    wallet.isConnected &&
    wallet.isSupportedChain &&
    envConfig.capabilities.hasVaultConfig &&
    envConfig.capabilities.hasTokenConfig &&
    VAULT_CONTRACT_INTEGRATION.abiReady,
  );

  const [mandateIdInput, setMandateIdInput] = useState('');
  const [agentId, setAgentId] = useState('');
  const [recipientInput, setRecipientInput] = useState('');
  const [recipientError, setRecipientError] = useState<string | null>(null);
  const [recipients, setRecipients] = useState<Address[]>([]);
  const [maxPerTx, setMaxPerTx] = useState('');
  const [aggregateBudget, setAggregateBudget] = useState('');
  const [expiryDateTime, setExpiryDateTime] = useState('');
  const [decimalsInput, setDecimalsInput] = useState(
    wallet.tokenBalance.decimals !== undefined ? String(wallet.tokenBalance.decimals) : '6',
  );
  const [errors, setErrors] = useState<string[]>([]);
  const [validatedDraft, setValidatedDraft] = useState<MandateDraftValidation | null>(null);
  const [txStatus, setTxStatus] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<Hex | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [revokeError, setRevokeError] = useState<string | null>(null);
  const [editingMandateId, setEditingMandateId] = useState<string | null>(null);
  const [editMaxPerTx, setEditMaxPerTx] = useState('');
  const [editBudget, setEditBudget] = useState('');
  const [editExpiryHours, setEditExpiryHours] = useState('24');
  const [editAddRecipients, setEditAddRecipients] = useState('');
  const [editRemoveRecipients, setEditRemoveRecipients] = useState<Address[]>([]);
  const [isUpdating, setIsUpdating] = useState(false);
  const [updateError, setUpdateError] = useState<string | null>(null);

  const openEditMandate = (m: MandateRecord) => {
    setUpdateError(null);
    setEditingMandateId(m.mandateId);
    setEditMaxPerTx(formatBaseUnits(m.maxPerPayment, m.tokenDecimals).replace(/,/g, ''));
    setEditBudget(formatBaseUnits(m.aggregateBudget, m.tokenDecimals).replace(/,/g, ''));
    setEditExpiryHours('24');
    setEditAddRecipients('');
    setEditRemoveRecipients([]);
  };

  const handleUpdateOnChain = async (m: MandateRecord) => {
    setUpdateError(null);
    if (!canExecuteOnChain || !activeVaultAddress || isNotVaultOwner) {
      setUpdateError(
        isNotVaultOwner && vaultOwner
          ? `Only the QrygentVault owner (${vaultOwner}) can update mandates on-chain.`
          : 'Connect the vault owner wallet on the verified testnet to update mandates.',
      );
      return;
    }

    try {
      const nextCap = parseDecimalToBaseUnits(editMaxPerTx, m.tokenDecimals);
      const nextBudget = parseDecimalToBaseUnits(editBudget, m.tokenDecimals);
      const hours = Number.parseFloat(editExpiryHours);
      if (nextCap <= 0n || nextBudget < m.spentAmount || nextCap > nextBudget) {
        setUpdateError(
          'Invalid limits: maxPerPayment must be > 0 and <= totalBudget, and totalBudget must be >= already spent.',
        );
        return;
      }
      if (!Number.isFinite(hours) || hours <= 0) {
        setUpdateError('Expiry extension hours must be a positive number.');
        return;
      }
      const addList = editAddRecipients
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => {
          if (!isAddress(s, { strict: false })) {
            throw new Error(`Invalid recipient address: ${s}`);
          }
          return getAddress(s);
        });
      const nextExpiry = BigInt(Math.floor(Date.now() / 1000) + Math.round(hours * 3600));

      setIsUpdating(true);
      const hash = await writeContractAsync({
        abi: QRYGENT_VAULT_ABI,
        address: activeVaultAddress,
        functionName: 'updateMandate',
        args: [m.mandateId as Hex, nextCap, nextBudget, nextExpiry, addList, editRemoveRecipients],
      });
      if (publicClient) {
        await publicClient.waitForTransactionReceipt({ hash });
      }
      setEditingMandateId(null);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['mandates'] }),
        qc.invalidateQueries({ queryKey: ['vault'] }),
      ]);
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : 'On-chain updateMandate failed.');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleAddRecipient = () => {
    const trimmed = recipientInput.trim();
    if (!trimmed) {
      setRecipientError('Paste a full 42-character 0x wallet address first, then click Add.');
      return;
    }
    if (!isAddress(trimmed, { strict: false })) {
      setRecipientError(
        'Invalid EVM address. It must start with 0x followed by 40 hex characters (not a truncated address like 0x1234…5678).',
      );
      return;
    }
    const checksummed = getAddress(trimmed.toLowerCase());
    if (recipients.some((r) => r.toLowerCase() === checksummed.toLowerCase())) {
      setRecipientError('This recipient address is already in the allowlist.');
      return;
    }
    setRecipientError(null);
    setErrors([]);
    setRecipients((prev) => [...prev, checksummed]);
    setRecipientInput('');
  };

  const handleRemoveRecipient = (addr: string) => {
    setRecipients((prev) => prev.filter((r) => r !== addr));
  };

  const handleValidateOrCreate = async (e: FormEvent) => {
    e.preventDefault();
    const nextErrors: string[] = [];
    setValidatedDraft(null);
    setTxStatus(null);
    setTxHash(null);

    if (mandateIdInput.trim() && !BYTES32_RE.test(mandateIdInput.trim())) {
      nextErrors.push('Custom Mandate ID must be a valid bytes32 hex value (0x + 64 hex chars).');
    }

    if (!BYTES32_RE.test(agentId.trim())) {
      nextErrors.push('Agent ID must be a valid bytes32 hex identifier (0x + 64 hex chars).');
    }

    if (recipients.length === 0) {
      nextErrors.push('At least one approved recipient address is required.');
    }

    const decimals = Number.parseInt(decimalsInput, 10);
    if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) {
      nextErrors.push('Token decimals must be an integer between 0 and 18.');
    }

    let maxBase = 0n;
    let budgetBase = 0n;
    try {
      maxBase = parseDecimalToBaseUnits(maxPerTx, Number.isInteger(decimals) ? decimals : 6);
      if (maxBase <= 0n) nextErrors.push('Maximum payment per transaction must be greater than 0.');
    } catch (err) {
      nextErrors.push(
        `Per-payment cap: ${err instanceof Error ? err.message : 'Invalid decimal amount.'}`,
      );
    }

    try {
      budgetBase = parseDecimalToBaseUnits(
        aggregateBudget,
        Number.isInteger(decimals) ? decimals : 6,
      );
      if (budgetBase <= 0n) nextErrors.push('Aggregate spending budget must be greater than 0.');
    } catch (err) {
      nextErrors.push(
        `Aggregate budget: ${err instanceof Error ? err.message : 'Invalid decimal amount.'}`,
      );
    }

    if (maxBase > 0n && budgetBase > 0n && maxBase > budgetBase) {
      nextErrors.push('Maximum amount per payment cannot exceed the aggregate spending budget.');
    }

    const parsedDate = Date.parse(expiryDateTime);
    const expiryUnix = Number.isNaN(parsedDate) ? 0 : Math.floor(parsedDate / 1000);
    const nowUnix = Math.floor(Date.now() / 1000);
    if (!expiryUnix || expiryUnix <= nowUnix) {
      nextErrors.push('Mandate expiry timestamp must be strictly in the future.');
    }

    if (nextErrors.length > 0) {
      setErrors(nextErrors);
      return;
    }

    const resolvedMandateId: Hex = mandateIdInput.trim()
      ? (mandateIdInput.trim().toLowerCase() as Hex)
      : keccak256(toHex(`qrygent:mandate:${agentId.trim()}:${Date.now()}:${Math.random()}`));

    const draft: MandateDraftValidation = {
      mandateId: resolvedMandateId,
      agentId: agentId.trim().toLowerCase() as Hex,
      recipients,
      maxPerPaymentBase: maxBase,
      aggregateBudgetBase: budgetBase,
      expiryUnix,
    };

    setErrors([]);
    setValidatedDraft(draft);

    if (!canExecuteOnChain || !activeVaultAddress || !envConfig.tokenAddress || isNotVaultOwner) {
      if (isNotVaultOwner && vaultOwner) {
        setErrors([
          `Policy validated locally, but QrygentVault.createMandate() is owner-only. Connect owner wallet ${vaultOwner} to submit on-chain (or deploy your own vault above).`,
        ]);
      }
      return;
    }

    try {
      setIsSubmitting(true);
      setTxStatus('Awaiting owner wallet signature for createMandate…');
      const hash = await writeContractAsync({
        abi: QRYGENT_VAULT_ABI,
        address: activeVaultAddress,
        functionName: 'createMandate',
        args: [
          draft.mandateId,
          draft.agentId,
          envConfig.tokenAddress,
          draft.recipients,
          draft.maxPerPaymentBase,
          draft.aggregateBudgetBase,
          BigInt(draft.expiryUnix),
        ],
      });
      setTxHash(hash);
      setTxStatus('Transaction submitted. Waiting for on-chain confirmation…');
      if (publicClient) {
        await publicClient.waitForTransactionReceipt({ hash });
      }
      setTxStatus(`Mandate ${truncateHex(draft.mandateId, 8, 6)} created on-chain.`);
      setMandateIdInput('');
      setRecipients([]);
      setMaxPerTx('');
      setAggregateBudget('');
      void qc.invalidateQueries({ queryKey: ['mandates'] });
      void qc.invalidateQueries({ queryKey: ['vault'] });
    } catch (err) {
      setTxStatus(null);
      setErrors([
        err instanceof Error ? err.message : 'On-chain createMandate transaction failed.',
      ]);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRevokeOnChain = async (mandateId: string) => {
    setRevokeError(null);
    if (!canExecuteOnChain || !activeVaultAddress || isNotVaultOwner) {
      setRevokeError(
        isNotVaultOwner && vaultOwner
          ? `Only the QrygentVault owner (${vaultOwner}) can revoke mandates on-chain.`
          : 'Connect the vault owner wallet on the verified testnet to revoke mandates.',
      );
      return;
    }
    try {
      setRevokingId(mandateId);
      const hash = await writeContractAsync({
        abi: QRYGENT_VAULT_ABI,
        address: activeVaultAddress,
        functionName: 'revokeMandate',
        args: [mandateId as Hex],
      });
      if (publicClient) {
        await publicClient.waitForTransactionReceipt({ hash });
      }
      void qc.invalidateQueries({ queryKey: ['mandates'] });
      void qc.invalidateQueries({ queryKey: ['vault'] });
      void qc.invalidateQueries({ queryKey: ['security', 'smart-contract'] });
    } catch (err) {
      setRevokeError(
        err instanceof Error ? err.message : 'On-chain mandate revocation reverted.',
      );
    } finally {
      setRevokingId(null);
    }
  };

  const explorerTxUrl = txHash ? buildExplorerTxUrl(txHash) : null;
  const mandatesState = mandatesQuery.data;

  return (
    <div className="space-y-8">
      <SectionHeader
        index="04"
        eyebrow="On-Chain Financial Permissions"
        title="Mandate Management"
        description="Define strict, contract-enforced spending envelopes: approved recipient allowlists, per-payment caps, aggregate budgets, and explicit expiry/revocation."
        actions={
          <ZoneBadge
            tone={
              envConfig.capabilities.hasVaultConfig && VAULT_CONTRACT_INTEGRATION.abiReady
                ? 'vault'
                : 'warning'
            }
          >
            {envConfig.capabilities.hasVaultConfig && VAULT_CONTRACT_INTEGRATION.abiReady
              ? 'Vault Contract Ready'
              : 'Configure Testnet Vault Env'}
          </ZoneBadge>
        }
      />

      <FactoryVaultBanner />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Create Mandate Policy Composer */}
        <LedgerCard className="lg:col-span-6 p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-[#141412]/10 pb-3">
            <h2 className="font-mono text-xs uppercase tracking-wider font-semibold text-[#141412]">
              Create Payment Mandate
            </h2>
            <span className="font-mono text-[10px] text-[#5F5E56]">Integer Base Units Only</span>
          </div>

          <form onSubmit={handleValidateOrCreate} className="space-y-4" noValidate>
            <div data-tour="mandate-agent" className="space-y-1.5">
              <label
                htmlFor="mandate-agent-id"
                className="block font-mono text-[10px] uppercase tracking-wider text-[#5F5E56]"
              >
                Authorized Agent ID (bytes32)
              </label>
              {registeredAgents.length > 0 ? (
                <select
                  aria-label="Select registered agent"
                  value={registeredAgents.some((a) => a.agentId === agentId) ? agentId : ''}
                  onChange={(e) => {
                    if (e.target.value) setAgentId(e.target.value);
                  }}
                  className="w-full px-3 py-2 border border-[#141412]/25 bg-[#F7F5F0] font-mono text-xs focus:outline-none focus:border-[#2B59C3]"
                >
                  <option value="">Choose a live registered ML-DSA-65 agent…</option>
                  {registeredAgents.map((a) => (
                    <option key={a.agentId} value={a.agentId}>
                      {a.label} ({truncateHex(a.agentId, 8, 6)})
                    </option>
                  ))}
                </select>
              ) : null}
              <input
                id="mandate-agent-id"
                type="text"
                value={agentId}
                onChange={(e) => setAgentId(e.target.value)}
                placeholder="0x..."
                className="w-full px-3 py-2 border border-[#141412]/25 bg-white font-mono text-xs focus:outline-none focus:border-[#2B59C3]"
              />
            </div>

            <div>
              <label
                htmlFor="mandate-id-optional"
                className="block font-mono text-[10px] uppercase tracking-wider text-[#5F5E56] mb-1"
              >
                Mandate ID (Optional bytes32 — auto-generated if blank)
              </label>
              <input
                id="mandate-id-optional"
                type="text"
                value={mandateIdInput}
                onChange={(e) => setMandateIdInput(e.target.value)}
                placeholder="Auto-derived keccak256 bytes32"
                className="w-full px-3 py-2 border border-[#141412]/25 bg-white font-mono text-xs focus:outline-none focus:border-[#2B59C3]"
              />
            </div>

            {/* Approved Recipient Allowlist */}
            <div data-tour="mandate-recipient" className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="mandate-recipient"
                  className="block font-mono text-[10px] uppercase tracking-wider text-[#56595C]"
                >
                  Approved Recipients Allowlist
                </label>
                {wallet.address ? (
                  <button
                    type="button"
                    onClick={() => {
                      setRecipientInput(wallet.address!);
                      setRecipientError(null);
                    }}
                    className="font-mono text-[10px] text-[#0D3B2E] hover:underline cursor-pointer"
                  >
                    Use my connected wallet ({truncateHex(wallet.address, 6, 4)})
                  </button>
                ) : null}
              </div>
              <div className="flex gap-2">
                <input
                  id="mandate-recipient"
                  type="text"
                  value={recipientInput}
                  onChange={(e) => {
                    setRecipientInput(e.target.value);
                    if (recipientError) setRecipientError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddRecipient();
                    }
                  }}
                  placeholder="0xRecipientAddress... (42 chars)"
                  className="flex-1 px-3 py-2 border border-[#141412]/25 bg-white font-mono text-xs focus:outline-none focus:border-[#0D3B2E]"
                />
                <button
                  type="button"
                  onClick={handleAddRecipient}
                  className="px-3 py-2 border border-[#0D3B2E] bg-[#0D3B2E] text-[#D4F857] hover:bg-[#0A2E24] font-mono text-xs font-semibold uppercase tracking-wider inline-flex items-center gap-1 cursor-pointer rounded-[2px]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              </div>
              {recipientError ? (
                <p role="alert" className="text-[11px] font-medium text-[#C92A2A] leading-snug">
                  {recipientError}
                </p>
              ) : null}
              {recipients.length > 0 ? (
                <ul className="space-y-1.5">
                  {recipients.map((addr) => (
                    <li
                      key={addr}
                      className="flex items-center justify-between gap-2 px-3 py-1.5 bg-[#F7F5F0] border border-[#141412]/15 font-mono text-[11px]"
                    >
                      <span className="truncate">{addr}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveRecipient(addr)}
                        aria-label={`Remove recipient ${addr}`}
                        className="text-[#C81E3A] hover:opacity-75 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[11px] text-[#5F5E56]">
                  Payments to any address outside this allowlist will revert on-chain.
                </p>
              )}
            </div>

            {/* Spending Caps */}
            <div data-tour="mandate-limits" className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="mandate-max-tx"
                  className="block font-mono text-[10px] uppercase tracking-wider text-[#5F5E56] mb-1"
                >
                  Max / Payment
                </label>
                <input
                  id="mandate-max-tx"
                  type="text"
                  inputMode="decimal"
                  value={maxPerTx}
                  onChange={(e) => setMaxPerTx(e.target.value)}
                  placeholder="250"
                  className="w-full px-3 py-2 border border-[#141412]/25 bg-white font-mono text-xs focus:outline-none focus:border-[#2B59C3]"
                />
              </div>
              <div>
                <label
                  htmlFor="mandate-budget"
                  className="block font-mono text-[10px] uppercase tracking-wider text-[#5F5E56] mb-1"
                >
                  Aggregate Budget
                </label>
                <input
                  id="mandate-budget"
                  type="text"
                  inputMode="decimal"
                  value={aggregateBudget}
                  onChange={(e) => setAggregateBudget(e.target.value)}
                  placeholder="3000"
                  className="w-full px-3 py-2 border border-[#141412]/25 bg-white font-mono text-xs focus:outline-none focus:border-[#2B59C3]"
                />
              </div>
              <div>
                <label
                  htmlFor="mandate-decimals"
                  className="block font-mono text-[10px] uppercase tracking-wider text-[#5F5E56] mb-1"
                >
                  Token Decimals
                </label>
                <input
                  id="mandate-decimals"
                  type="number"
                  min={0}
                  max={18}
                  value={decimalsInput}
                  onChange={(e) => setDecimalsInput(e.target.value)}
                  className="w-full px-3 py-2 border border-[#141412]/25 bg-white font-mono text-xs focus:outline-none focus:border-[#2B59C3]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="mandate-expiry"
                className="block font-mono text-[10px] uppercase tracking-wider text-[#5F5E56] mb-1"
              >
                Expiry Date &amp; Time (Local)
              </label>
              <input
                id="mandate-expiry"
                type="datetime-local"
                value={expiryDateTime}
                onChange={(e) => setExpiryDateTime(e.target.value)}
                className="w-full px-3 py-2 border border-[#141412]/25 bg-white font-mono text-xs focus:outline-none focus:border-[#2B59C3]"
              />
            </div>
            </div>

            {errors.length > 0 ? (
              <ErrorAlert
                title="Mandate Policy Validation Failed"
                message={errors.join(' ')}
              />
            ) : null}

            {txStatus ? (
              <div
                role="status"
                className="p-3 border border-[#2E4A00]/35 bg-[#2E4A00]/10 text-xs text-[#141412] flex flex-wrap items-center justify-between gap-2"
              >
                <span className="inline-flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#2E4A00] shrink-0" />
                  <span>{txStatus}</span>
                </span>
                {explorerTxUrl ? (
                  <a
                    href={explorerTxUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-[11px] text-[#2B59C3] underline"
                  >
                    View Tx <ExternalLink className="w-3 h-3" />
                  </a>
                ) : null}
              </div>
            ) : null}

            {validatedDraft && !canExecuteOnChain ? (
              <div
                role="status"
                className="p-3.5 bg-[#0D0E0D] text-[#F4F1EA] font-mono text-[11px] space-y-1.5 rounded-[2px]"
              >
                <div className="text-[#B8F229] uppercase text-[10px]">
                  Policy Validated Locally · Connect Owner Wallet on Verified Testnet
                </div>
                <div>mandateId (bytes32): {truncateHex(validatedDraft.mandateId, 10, 8)}</div>
                <div>maxPerPayment (uint256): {validatedDraft.maxPerPaymentBase.toString()}</div>
                <div>aggregateBudget (uint256): {validatedDraft.aggregateBudgetBase.toString()}</div>
                <div>expiry (unix): {validatedDraft.expiryUnix}</div>
                <div>recipients: {validatedDraft.recipients.length} allowlisted</div>
                <div className="text-[#9C9A91] pt-1 border-t border-[#262924]">
                  On-chain submission is disabled until{' '}
                  {activeVaultAddress
                    ? 'your owner wallet is connected to the configured testnet'
                    : 'VITE_VAULT_ADDRESS & testnet env vars are configured'}
                  .
                </div>
              </div>
            ) : null}

            {isNotVaultOwner && vaultOwner ? (
              <div className="p-3 bg-[#B45309]/10 border border-[#B45309]/40 text-xs text-[#141412] space-y-1">
                <div className="font-mono text-[10px] uppercase tracking-wider font-semibold text-[#B45309]">
                  Read-Only Wallet (Not Contract Owner)
                </div>
                <p className="text-[#5F5E56] leading-relaxed">
                  Only the contract owner (<code>{truncateHex(vaultOwner, 6, 4)}</code>) can create
                  or revoke mandates on this vault. You can still validate mandate math locally
                  without spending gas.
                </p>
              </div>
            ) : null}

            <button
              type="submit"
              data-tour="mandate-submit"
              disabled={isSubmitting || (canExecuteOnChain && isNotVaultOwner)}
              className="w-full py-2.5 px-4 bg-[#0D0E0D] text-[#B8F229] font-mono text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer hover:bg-[#1a1c19] disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Lock className="w-3.5 h-3.5" />
              {isSubmitting
                ? 'Submitting On-Chain…'
                : canExecuteOnChain && isNotVaultOwner && vaultOwner
                  ? `Owner Wallet Required (${truncateHex(vaultOwner, 6, 4)})`
                  : canExecuteOnChain
                    ? 'Create Mandate On-Chain'
                    : 'Validate Mandate Policy'}
            </button>
          </form>
        </LedgerCard>

        {/* Active On-Chain Mandates List */}
        <div className="lg:col-span-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-mono text-xs uppercase tracking-widest text-[#141412] font-semibold">
              Active &amp; Revoked Mandates
            </h2>
            <button
              type="button"
              onClick={() => mandatesQuery.refetch()}
              className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase text-[#5F5E56] hover:text-[#141412] cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${mandatesQuery.isFetching ? 'animate-spin' : ''}`} />
              Refresh Chain
            </button>
          </div>

          {revokeError ? (
            <HumanizedVerdictCard error={revokeError} layer="SMART_CONTRACT" />
          ) : null}

          {mandatesState?.status === 'unconfigured' ? (
            <UnavailableIntegrationCard
              title="On-Chain Mandates Cannot Be Loaded Yet"
              reason={mandatesState.reason}
              missing={mandatesState.missing}
              owner={mandatesState.owner}
            />
          ) : mandatesState?.status === 'error' ? (
            <ErrorAlert title="Failed to Read On-Chain Mandates" message={mandatesState.message} />
          ) : mandatesState?.status === 'ready' ? (
            mandatesState.data.length === 0 ? (
              <LedgerCard className="p-6 text-xs text-[#5F5E56]">
                Connected to QrygentVault. Zero mandates have been created on-chain yet.
              </LedgerCard>
            ) : (
              <div className="space-y-4">
                {mandatesState.data.map((m) => (
                  <LedgerCard key={m.mandateId} className="p-5 space-y-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-[#141412]">
                            Mandate {truncateHex(m.mandateId, 8, 6)}
                          </span>
                          <ZoneBadge
                            tone={
                              m.status === 'active'
                                ? 'vault'
                                : m.status === 'revoked'
                                  ? 'error'
                                  : 'warning'
                            }
                          >
                            {m.status}
                          </ZoneBadge>
                        </div>
                        <div className="font-mono text-[11px] text-[#5F5E56]">
                          Agent: {truncateHex(m.agentId, 8, 6)} · Cap:{' '}
                          {formatBaseUnits(m.maxPerPayment, m.tokenDecimals)} {m.tokenSymbol}/tx
                        </div>
                      </div>

                      {m.status !== 'revoked' ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              editingMandateId === m.mandateId
                                ? setEditingMandateId(null)
                                : openEditMandate(m)
                            }
                            disabled={!canExecuteOnChain || isNotVaultOwner}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#141412]/30 text-[#141412] font-mono text-[10px] uppercase tracking-wider hover:bg-[#ECEAE3] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                          >
                            <Pencil className="w-3 h-3" />
                            {editingMandateId === m.mandateId ? 'Cancel Edit' : 'Edit'}
                          </button>
                          {m.status === 'active' ? (
                            <button
                              type="button"
                              onClick={() => handleRevokeOnChain(m.mandateId)}
                              disabled={revokingId === m.mandateId || !canExecuteOnChain || isNotVaultOwner}
                              title={
                                isNotVaultOwner && vaultOwner
                                  ? `Owner wallet ${vaultOwner} required to revoke on-chain`
                                  : undefined
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#C81E3A] text-[#C81E3A] font-mono text-[10px] uppercase tracking-wider hover:bg-[#C81E3A] hover:text-white transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                            >
                              <Ban className="w-3 h-3" />
                              {revokingId === m.mandateId ? 'Revoking…' : 'Revoke On-Chain'}
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                    </div>

                    <MandateBudgetRuler mandate={m} />

                    {editingMandateId === m.mandateId ? (
                      <div className="p-4 bg-[#F7F5F0] border border-[#141412]/15 space-y-3">
                        <div className="font-mono text-[10px] uppercase tracking-wider font-semibold text-[#141412]">
                          Update Mandate On-Chain ({m.tokenSymbol})
                        </div>
                        {updateError ? (
                          <HumanizedVerdictCard error={updateError} layer="SMART_CONTRACT" />
                        ) : null}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <div>
                            <label className="block font-mono text-[10px] uppercase text-[#5F5E56] mb-1">
                              Max / Tx
                            </label>
                            <input
                              type="text"
                              value={editMaxPerTx}
                              onChange={(e) => setEditMaxPerTx(e.target.value)}
                              className="w-full px-2.5 py-1.5 bg-white border border-[#141412]/20 font-mono text-xs"
                            />
                          </div>
                          <div>
                            <label className="block font-mono text-[10px] uppercase text-[#5F5E56] mb-1">
                              Total Budget
                            </label>
                            <input
                              type="text"
                              value={editBudget}
                              onChange={(e) => setEditBudget(e.target.value)}
                              className="w-full px-2.5 py-1.5 bg-white border border-[#141412]/20 font-mono text-xs"
                            />
                          </div>
                          <div>
                            <label className="block font-mono text-[10px] uppercase text-[#5F5E56] mb-1">
                              New Expiry (hrs from now)
                            </label>
                            <input
                              type="text"
                              value={editExpiryHours}
                              onChange={(e) => setEditExpiryHours(e.target.value)}
                              className="w-full px-2.5 py-1.5 bg-white border border-[#141412]/20 font-mono text-xs"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block font-mono text-[10px] uppercase text-[#5F5E56] mb-1">
                            Add Recipients (comma-separated 0x addresses, optional)
                          </label>
                          <input
                            type="text"
                            value={editAddRecipients}
                            onChange={(e) => setEditAddRecipients(e.target.value)}
                            placeholder="0x..., 0x..."
                            className="w-full px-2.5 py-1.5 bg-white border border-[#141412]/20 font-mono text-xs"
                          />
                        </div>
                        {m.approvedRecipients.length > 0 ? (
                          <div className="space-y-1">
                            <div className="font-mono text-[10px] uppercase text-[#5F5E56]">
                              Remove Approved Recipients (click to toggle)
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {m.approvedRecipients.map((addr) => {
                                const marked = editRemoveRecipients.includes(addr);
                                return (
                                  <button
                                    key={addr}
                                    type="button"
                                    onClick={() =>
                                      setEditRemoveRecipients((prev) =>
                                        prev.includes(addr)
                                          ? prev.filter((x) => x !== addr)
                                          : [...prev, addr],
                                      )
                                    }
                                    className={`font-mono text-[10px] px-2 py-0.5 border cursor-pointer ${
                                      marked
                                        ? 'bg-[#C81E3A] text-white border-[#C81E3A] line-through'
                                        : 'bg-white text-[#141412] border-[#141412]/20'
                                    }`}
                                  >
                                    {truncateHex(addr, 6, 4)}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ) : null}
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            disabled={isUpdating}
                            onClick={() => handleUpdateOnChain(m)}
                            className="px-3.5 py-1.5 bg-[#0D3B2E] text-[#D4F857] font-mono text-[11px] uppercase tracking-wider cursor-pointer disabled:opacity-45"
                          >
                            {isUpdating ? 'Updating On-Chain…' : 'Save Mandate Update'}
                          </button>
                        </div>
                      </div>
                    ) : null}

                    {m.approvedRecipients.length > 0 ? (
                      <div className="pt-2 border-t border-[#141412]/10 space-y-1">
                        <div className="font-mono text-[10px] uppercase text-[#5F5E56]">
                          Approved Recipients ({m.approvedRecipients.length})
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {m.approvedRecipients.map((addr) => (
                            <span
                              key={addr}
                              className="font-mono text-[10px] px-2 py-0.5 bg-[#F7F5F0] border border-[#141412]/15 text-[#141412]"
                            >
                              {truncateHex(addr, 6, 4)}
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </LedgerCard>
                ))}
              </div>
            )
          ) : null}

          <LedgerCard className="p-5 space-y-3">
            <div className="font-mono text-[10px] uppercase tracking-wider text-[#56595C]">
              On-Chain Smart Contract Enforcement Guarantees
            </div>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#141412]">
              <li className="p-2.5 bg-[#F7F5F0] border border-[#141412]/10">
                ✓ Independent recipient allowlist verification
              </li>
              <li className="p-2.5 bg-[#F7F5F0] border border-[#141412]/10">
                ✓ Per-payment maximum cap enforcement
              </li>
              <li className="p-2.5 bg-[#F7F5F0] border border-[#141412]/10">
                ✓ Aggregate remaining budget accounting
              </li>
              <li className="p-2.5 bg-[#F7F5F0] border border-[#141412]/10">
                ✓ Immediate on-chain expiry &amp; revocation
              </li>
            </ul>
          </LedgerCard>
        </div>
      </div>
    </div>
  );
}

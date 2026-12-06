import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowDownLeft, ArrowUpRight, CheckCircle2, ExternalLink, Lock, Plus, ShieldCheck } from 'lucide-react';
import { decodeEventLog, getAddress, isAddress, type Address, type Hex } from 'viem';
import { usePublicClient, useReadContract, useWriteContract } from 'wagmi';
import { envConfig } from '../config/env';
import { buildExplorerAddressUrl, buildExplorerTxUrl } from '../config/chain';
import { formatBaseUnits, parseDecimalToBaseUnits, truncateHex } from '../domain/units';
import {
  useActiveVaultAddress,
  useUserVaults,
  useVaultSummary,
  useWalletNetwork,
} from '../hooks/useQrygentData';
import { ERC20_ABI } from '../services/contracts/erc20';
import {
  QRYGENT_VAULT_ABI,
  QRYGENT_VAULT_FACTORY_ABI,
  setActiveVaultAddress,
  VAULT_CONTRACT_INTEGRATION,
} from '../services/contracts/vaultInterface';
import { FactoryVaultBanner } from '../components/vault/FactoryVaultBanner';
import {
  LedgerCard,
  SectionHeader,
  TestnetAssetBadge,
  UnavailableIntegrationCard,
  ZoneBadge,
} from '../components/primitives/AtelierPrimitives';
import { HumanizedVerdictCard } from '../components/primitives/HumanizedVerdictCard';

export function VaultPage() {
  const qc = useQueryClient();
  const wallet = useWalletNetwork();
  const activeVaultAddress = useActiveVaultAddress();
  const userVaultsQuery = useUserVaults(wallet.address);
  const vaultQuery = useVaultSummary();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();

  const [tab, setTab] = useState<'deposit' | 'withdraw'>('deposit');
  const [amountInput, setAmountInput] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [parsedBaseUnits, setParsedBaseUnits] = useState<bigint | null>(null);
  const [txStatus, setTxStatus] = useState<string | null>(null);
  const [lastTxHash, setLastTxHash] = useState<Hex | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCreatingVault, setIsCreatingVault] = useState(false);
  const [newVerifierInput, setNewVerifierInput] = useState('');
  const [newOwnerInput, setNewOwnerInput] = useState('');
  const [recoveryToInput, setRecoveryToInput] = useState('');
  const [govStatus, setGovStatus] = useState<string | null>(null);
  const [govError, setGovError] = useState<string | null>(null);
  const [isGovSubmitting, setIsGovSubmitting] = useState(false);

  const vaultData = vaultQuery.data?.status === 'ready' ? vaultQuery.data.data : null;
  const verifiedDecimals = wallet.tokenBalance.decimals ?? vaultData?.tokenDecimals ?? null;
  const tokenSymbol = wallet.tokenBalance.symbol ?? vaultData?.tokenSymbol ?? 'TEST TOKEN';
  const isVaultOwner = Boolean(
    wallet.address &&
    vaultData?.ownerAddress &&
    wallet.address.toLowerCase() === vaultData.ownerAddress.toLowerCase(),
  );
  const isNotVaultOwner = Boolean(
    wallet.isConnected && vaultData?.ownerAddress && !isVaultOwner,
  );

  const canExecuteOnChain = Boolean(
    wallet.isConnected &&
    wallet.isSupportedChain &&
    envConfig.capabilities.hasChainConfig &&
    activeVaultAddress &&
    envConfig.capabilities.hasTokenConfig &&
    VAULT_CONTRACT_INTEGRATION.abiReady,
  );

  const allowanceQuery = useReadContract({
    abi: ERC20_ABI,
    address: envConfig.tokenAddress ?? undefined,
    functionName: 'allowance',
    args:
      wallet.address && activeVaultAddress
        ? [wallet.address, activeVaultAddress]
        : undefined,
    query: {
      enabled: Boolean(canExecuteOnChain && wallet.address && activeVaultAddress),
    },
  });

  const handleAmountChange = (value: string) => {
    setAmountInput(value);
    setValidationError(null);
    setTxStatus(null);
    setParsedBaseUnits(null);

    if (!value.trim()) return;
    const decimalsForPreview = verifiedDecimals ?? 6;
    try {
      const units = parseDecimalToBaseUnits(value, decimalsForPreview);
      if (units <= 0n) {
        setValidationError('Amount must be greater than zero.');
      } else {
        setParsedBaseUnits(units);
      }
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : 'Invalid token amount.');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setValidationError(null);
    setTxStatus(null);
    setLastTxHash(null);

    if (!amountInput.trim() || parsedBaseUnits === null || parsedBaseUnits <= 0n) {
      setValidationError('Enter a valid positive token amount before submitting.');
      return;
    }
    if (!canExecuteOnChain || !envConfig.tokenAddress || !activeVaultAddress) {
      setValidationError(
        'On-chain execution is blocked until wallet is connected on the verified testnet and the Vault contract ABI & addresses are configured.',
      );
      return;
    }
    if (isNotVaultOwner && vaultData?.ownerAddress) {
      setValidationError(
        `Blocked before sending tx: QrygentVault.deposit() and withdraw() are owner-only. Only ${vaultData.ownerAddress} can execute vault custody writes on this contract.`,
      );
      return;
    }

    setIsSubmitting(true);
    try {
      if (tab === 'deposit') {
        const currentAllowance = allowanceQuery.data ?? 0n;
        if (currentAllowance < parsedBaseUnits) {
          setTxStatus(`Step 1/2: Approving ${amountInput} ${tokenSymbol} in wallet…`);
          const approveHash = await writeContractAsync({
            abi: ERC20_ABI,
            address: envConfig.tokenAddress,
            functionName: 'approve',
            args: [activeVaultAddress, parsedBaseUnits],
          });
          setTxStatus('Waiting for ERC-20 approval confirmation…');
          if (publicClient) {
            await publicClient.waitForTransactionReceipt({ hash: approveHash });
          }
        }

        setTxStatus(`Step 2/2: Depositing ${amountInput} ${tokenSymbol} into QrygentVault…`);
        const depositHash = await writeContractAsync({
          abi: QRYGENT_VAULT_ABI,
          address: activeVaultAddress,
          functionName: 'deposit',
          args: [envConfig.tokenAddress, parsedBaseUnits],
        });
        setTxStatus('Waiting for deposit confirmation…');
        if (publicClient) {
          await publicClient.waitForTransactionReceipt({ hash: depositHash });
        }
        setLastTxHash(depositHash);
        setTxStatus(`Deposited ${amountInput} ${tokenSymbol} into QrygentVault.`);
      } else {
        setTxStatus(`Withdrawing ${amountInput} ${tokenSymbol} from QrygentVault…`);
        const withdrawHash = await writeContractAsync({
          abi: QRYGENT_VAULT_ABI,
          address: activeVaultAddress,
          functionName: 'withdraw',
          args: [envConfig.tokenAddress, parsedBaseUnits],
        });
        setTxStatus('Waiting for withdrawal confirmation…');
        if (publicClient) {
          await publicClient.waitForTransactionReceipt({ hash: withdrawHash });
        }
        setLastTxHash(withdrawHash);
        setTxStatus(`Withdrew ${amountInput} ${tokenSymbol} from QrygentVault.`);
      }

      setAmountInput('');
      setParsedBaseUnits(null);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['vault'] }),
        allowanceQuery.refetch(),
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Transaction failed.';
      if (msg.toLowerCase().includes('not been authorized')) {
        setValidationError(
          'Your wallet extension has not authorized this origin yet. Click Disconnect in the sidebar, then reconnect your wallet and approve the connection prompt.',
        );
      } else {
        setValidationError(msg);
      }
      setTxStatus(null);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreatePersonalVault = async () => {
    if (!envConfig.factoryAddress || !wallet.isConnected || !wallet.isSupportedChain) return;
    setValidationError(null);
    setTxStatus(null);
    setIsCreatingVault(true);
    try {
      setTxStatus('Deploying your personal QrygentVault via QrygentVaultFactory…');
      const hash = await writeContractAsync({
        abi: QRYGENT_VAULT_FACTORY_ABI,
        address: envConfig.factoryAddress,
        functionName: 'createVault',
        args: ['0x0000000000000000000000000000000000000000'],
      });
      setTxStatus('Waiting for personal vault deployment confirmation…');
      let createdVault: Address | null = null;
      if (publicClient) {
        const receipt = await publicClient.waitForTransactionReceipt({ hash });
        for (const log of receipt.logs) {
          try {
            const decoded = decodeEventLog({
              abi: QRYGENT_VAULT_FACTORY_ABI,
              data: log.data,
              topics: log.topics,
            });
            if (decoded.eventName === 'VaultCreated' && decoded.args.vault) {
              createdVault = decoded.args.vault;
              break;
            }
          } catch {
            // Ignore unrelated logs
          }
        }
      }
      await userVaultsQuery.refetch();
      if (createdVault) {
        setActiveVaultAddress(createdVault);
        setLastTxHash(hash);
        setTxStatus(`Personal QrygentVault deployed at ${truncateHex(createdVault, 8, 6)}.`);
      }
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : 'Failed to create personal vault.');
      setTxStatus(null);
    } finally {
      setIsCreatingVault(false);
    }
  };

  const tokenExplorerUrl = envConfig.tokenAddress
    ? buildExplorerAddressUrl(envConfig.tokenAddress)
    : null;
  const vaultExplorerUrl = activeVaultAddress
    ? buildExplorerAddressUrl(activeVaultAddress)
    : null;
  const lastTxUrl = lastTxHash ? buildExplorerTxUrl(lastTxHash) : null;

  const availableVaults = Array.from(
    new Set([
      ...(userVaultsQuery.data ?? []),
      ...(envConfig.vaultAddress ? [envConfig.vaultAddress] : []),
    ]),
  );

  return (
    <div className="space-y-8">
      <SectionHeader
        index="02"
        eyebrow="Programmable Custody"
        title="Vault Management"
        description="Deposit supported testnet ERC-20 tokens into the Qrygent Vault, monitor available vs. mandate-committed liquidity, and execute owner-only withdrawals."
        actions={<TestnetAssetBadge />}
      />

      {envConfig.factoryAddress ? (
        <LedgerCard className="p-4 flex flex-wrap items-center justify-between gap-4 bg-[#F7F5F0]">
          <div className="space-y-1">
            <div className="font-mono text-[10px] uppercase tracking-wider text-[#5F5E56]">
              Active Vault Selection · Multi-User Factory Enabled
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {availableVaults.map((vAddr) => {
                const isSelected =
                  activeVaultAddress?.toLowerCase() === vAddr.toLowerCase();
                const isPersonal = (userVaultsQuery.data ?? []).some(
                  (u) => u.toLowerCase() === vAddr.toLowerCase(),
                );
                return (
                  <button
                    key={vAddr}
                    type="button"
                    onClick={() => setActiveVaultAddress(vAddr)}
                    className={`px-2.5 py-1 font-mono text-[11px] border cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[#0D0E0D] text-[#B8F229] border-[#0D0E0D]'
                        : 'bg-white text-[#141412] border-[#141412]/20 hover:bg-[#ECEAE3]'
                    }`}
                  >
                    {truncateHex(vAddr, 6, 4)} {isPersonal ? '(Yours)' : '(Demo)'}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={handleCreatePersonalVault}
            disabled={!wallet.isConnected || !wallet.isSupportedChain || isCreatingVault}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0D0E0D] text-[#B8F229] font-mono text-xs uppercase tracking-wider cursor-pointer disabled:opacity-45"
          >
            <Plus className="w-3.5 h-3.5" />
            {isCreatingVault ? 'Deploying Vault…' : 'Create My Vault (1-Click)'}
          </button>
        </LedgerCard>
      ) : null}

      {/* Balance & Contract Context Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <LedgerCard className="lg:col-span-7 p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#141412]/10">
            <span className="font-mono text-[10px] uppercase tracking-widest text-[#5F5E56]">
              Custody Balances (Base-Unit Accurate)
            </span>
            <ZoneBadge tone={wallet.isSupportedChain ? 'vault' : 'warning'}>
              {wallet.isSupportedChain
                ? `Verified Chain ${envConfig.chainId}`
                : wallet.isWrongChain
                  ? `Unsupported Chain ${wallet.activeChainId}`
                  : 'Chain Unconfigured / Disconnected'}
            </ZoneBadge>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div className="space-y-1.5">
              <div className="font-mono text-[10px] uppercase tracking-wider text-[#5F5E56]">
                Connected Wallet Token Balance
              </div>
              {wallet.tokenBalance.enabled &&
                wallet.tokenBalance.rawBalance !== undefined &&
                verifiedDecimals !== null ? (
                <>
                  <div className="font-mono text-3xl font-light text-[#141412]">
                    {formatBaseUnits(wallet.tokenBalance.rawBalance, verifiedDecimals)}{' '}
                    <span className="text-sm font-medium">{tokenSymbol}</span>
                  </div>
                  <div className="font-mono text-[11px] text-[#5F5E56]">
                    Base units: {wallet.tokenBalance.rawBalance.toString()} ({verifiedDecimals}{' '}
                    decimals)
                  </div>
                </>
              ) : (
                <>
                  <div className="font-mono text-3xl font-light text-[#141412]/35">—</div>
                  <div className="text-xs text-[#5F5E56]">
                    {wallet.tokenBalance.error
                      ? `RPC read failed: ${wallet.tokenBalance.error.message}`
                      : 'Connect wallet on verified testnet with VITE_TOKEN_ADDRESS configured.'}
                  </div>
                </>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="font-mono text-[10px] uppercase tracking-wider text-[#5F5E56]">
                Vault Contract Balance
              </div>
              {vaultData ? (
                <>
                  <div className="font-mono text-3xl font-light text-[#141412]">
                    {formatBaseUnits(vaultData.totalBalance, vaultData.tokenDecimals)}{' '}
                    <span className="text-sm font-medium">{vaultData.tokenSymbol}</span>
                  </div>
                  <div className="font-mono text-[11px] text-[#5F5E56]">
                    Available: {formatBaseUnits(vaultData.availableBudget, vaultData.tokenDecimals)}{' '}
                    · Spent: {formatBaseUnits(vaultData.totalSpent, vaultData.tokenDecimals)}
                  </div>
                </>
              ) : (
                <>
                  <div className="font-mono text-3xl font-light text-[#141412]/35">—</div>
                  <div className="text-xs text-[#56595C]">
                    {vaultQuery.data?.status === 'error'
                      ? vaultQuery.data.message
                      : 'Connect to QDay Aevum to load vault custody balance.'}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Contract Metadata Footer */}
          {vaultData?.ownerAddress ? (
            <div className="p-3 bg-[#F7F5F0] border border-[#141412]/15 text-xs flex flex-wrap items-center justify-between gap-2">
              <div className="font-mono text-[11px] text-[#5F5E56]">
                Contract Owner:{' '}
                <span className="text-[#141412] font-medium">
                  {truncateHex(vaultData.ownerAddress, 8, 6)}
                </span>
              </div>
              {wallet.isConnected ? (
                isVaultOwner ? (
                  <ZoneBadge tone="vault">Connected as Vault Owner</ZoneBadge>
                ) : (
                  <ZoneBadge tone="warning">
                    Connected wallet is not owner (deposits/withdrawals are owner-only)
                  </ZoneBadge>
                )
              ) : null}
            </div>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4 border-t border-[#141412]/10 font-mono text-[11px]">
            <div className="p-3 bg-[#F7F5F0] border border-[#141412]/10">
              <div className="text-[10px] uppercase text-[#5F5E56]">Test Token Contract</div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span>
                  {envConfig.tokenAddress ? truncateHex(envConfig.tokenAddress, 8, 6) : 'Not set'}
                </span>
                {tokenExplorerUrl ? (
                  <a
                    href={tokenExplorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[#2B59C3] hover:underline"
                  >
                    Explorer <ExternalLink className="w-3 h-3" />
                  </a>
                ) : null}
              </div>
            </div>

            <div className="p-3 bg-[#F7F5F0] border border-[#141412]/10">
              <div className="text-[10px] uppercase text-[#5F5E56]">Qrygent Vault Contract</div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span>
                  {activeVaultAddress ? truncateHex(activeVaultAddress, 8, 6) : 'Not set'}
                </span>
                {vaultExplorerUrl ? (
                  <a
                    href={vaultExplorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[#2B59C3] hover:underline"
                  >
                    Explorer <ExternalLink className="w-3 h-3" />
                  </a>
                ) : null}
              </div>
            </div>
          </div>
        </LedgerCard>

        {/* Deposit / Withdraw Action Panel */}
        <LedgerCard
          data-tour="vault-deposit-panel"
          data-tour-deposited={lastTxHash ? '1' : '0'}
          className="lg:col-span-5 p-6 space-y-5"
        >
          <div className="grid grid-cols-2 border border-[#141412]/20 p-1 bg-[#F7F5F0]">
            <button
              type="button"
              onClick={() => {
                setTab('deposit');
                setValidationError(null);
                setTxStatus(null);
              }}
              className={`py-2 font-mono text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${tab === 'deposit' ? 'bg-[#0D0E0D] text-[#B8F229]' : 'text-[#5F5E56]'
                }`}
            >
              <ArrowDownLeft className="w-3.5 h-3.5" />
              Deposit
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('withdraw');
                setValidationError(null);
                setTxStatus(null);
              }}
              className={`py-2 font-mono text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${tab === 'withdraw' ? 'bg-[#0D0E0D] text-[#B8F229]' : 'text-[#5F5E56]'
                }`}
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              Withdraw
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div data-tour="vault-amount" className="space-y-1.5">
              <label
                htmlFor="vault-amount"
                className="block font-mono text-[10px] uppercase tracking-wider text-[#5F5E56]"
              >
                {tab === 'deposit' ? 'Deposit Amount (Testnet Token)' : 'Owner Withdrawal Amount'}
              </label>
              <div className="flex border border-[#141412]/25 bg-white focus-within:border-[#2B59C3]">
                <input
                  id="vault-amount"
                  type="text"
                  inputMode="decimal"
                  value={amountInput}
                  onChange={(e) => handleAmountChange(e.target.value)}
                  placeholder="0.00"
                  className="flex-1 px-3 py-2.5 font-mono text-base bg-transparent focus:outline-none"
                />
                <span className="px-3 py-2.5 bg-[#ECEAE3] font-mono text-xs text-[#141412] border-l border-[#141412]/15 flex items-center">
                  {tokenSymbol}
                </span>
              </div>
              {parsedBaseUnits !== null ? (
                <div className="font-mono text-[11px] text-[#2E4A00]">
                  Encoded uint256 base units: {parsedBaseUnits.toString()}{' '}
                  {verifiedDecimals === null ? '(previewing 6 decimals until token verified)' : ''}
                </div>
              ) : null}
            </div>

            {validationError ? (
              <HumanizedVerdictCard error={validationError} layer="SMART_CONTRACT" />
            ) : null}

            {txStatus ? (
              <div className="p-3 bg-[#ECFDF5] border border-[#065F46]/30 text-xs text-[#065F46] space-y-1">
                <div className="flex items-center gap-1.5 font-mono font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{txStatus}</span>
                </div>
                {lastTxUrl ? (
                  <a
                    href={lastTxUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-[11px] underline"
                  >
                    View transaction on explorer <ExternalLink className="w-3 h-3" />
                  </a>
                ) : null}
              </div>
            ) : null}

            <div className="p-3 bg-[#F7F5F0] border border-[#141412]/15 text-[11px] text-[#5F5E56] space-y-1">
              <div className="font-mono text-[10px] uppercase text-[#141412] font-semibold">
                {tab === 'deposit' ? 'Two-Step ERC-20 Deposit Flow' : 'Owner-Only Contract Rule'}
              </div>
              <p>
                {tab === 'deposit'
                  ? 'Requires ERC-20 approve(vault, amount) followed by vault.deposit(...) on the verified testnet.'
                  : 'Withdrawals are enforced on-chain as owner-only. The PQC verifier signer can never withdraw funds.'}
              </p>
            </div>

            {isNotVaultOwner && vaultData?.ownerAddress ? (
              <div className="p-3 bg-[#B45309]/10 border border-[#B45309]/40 text-xs text-[#141412] space-y-1">
                <div className="font-mono text-[10px] uppercase tracking-wider font-semibold text-[#B45309]">
                  Read-Only Wallet (Not Contract Owner)
                </div>
                <p className="text-[#5F5E56] leading-relaxed">
                  Your connected wallet (<code>{truncateHex(wallet.address ?? '', 6, 4)}</code>) is
                  not the owner of this deployed <code>QrygentVault</code> (owner is{' '}
                  <code>{truncateHex(vaultData.ownerAddress, 6, 4)}</code>). Deposit &amp; withdraw
                  are locked so you don&apos;t waste gas on an{' '}
                  <code>OwnableUnauthorizedAccount</code> revert.
                </p>
              </div>
            ) : null}

            <button
              type="submit"
              data-tour="vault-submit"
              disabled={!canExecuteOnChain || isNotVaultOwner || isSubmitting}
              className="w-full py-3 px-4 bg-[#0D3B2E] text-[#D4F857] hover:bg-[#0A2E24] font-mono text-xs font-semibold uppercase tracking-wider flex items-center justify-center gap-2 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer rounded-[2px]"
            >
              <Lock className="w-3.5 h-3.5" />
              {isSubmitting
                ? 'Confirming in Wallet…'
                : isNotVaultOwner && vaultData?.ownerAddress
                  ? `Owner Wallet Required (${truncateHex(vaultData.ownerAddress, 6, 4)})`
                  : canExecuteOnChain
                    ? tab === 'deposit'
                      ? 'Approve & Deposit Test Tokens'
                      : 'Execute Owner Withdrawal'
                    : 'Connect Wallet on QDay Aevum to Continue'}
            </button>
          </form>
        </LedgerCard>
      </div>

      {/* Vault Governance & Recovery */}
      {vaultData ? (
        <LedgerCard className="p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#141412]/10">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#0D3B2E]" />
              <h2 className="font-mono text-xs uppercase tracking-widest text-[#141412] font-semibold">
                Vault Governance &amp; Recovery
              </h2>
            </div>
            <div className="font-mono text-[11px] text-[#5F5E56]">
              Owner: {vaultData.ownerAddress ? truncateHex(vaultData.ownerAddress, 6, 4) : '—'} ·
              Verifier: {vaultData.verifierSigner ? truncateHex(vaultData.verifierSigner, 6, 4) : '—'}
            </div>
          </div>

          {vaultData.pendingOwner &&
          vaultData.pendingOwner !== '0x0000000000000000000000000000000000000000' ? (
            <div className="p-3 bg-[#ECFDF5] border border-[#065F46]/30 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="font-mono text-[#065F46]">
                Pending ownership transfer to <strong>{truncateHex(vaultData.pendingOwner, 8, 6)}</strong>
              </div>
              {wallet.address?.toLowerCase() === vaultData.pendingOwner.toLowerCase() ? (
                <button
                  type="button"
                  disabled={isGovSubmitting || !activeVaultAddress}
                  onClick={async () => {
                    if (!activeVaultAddress) return;
                    setGovError(null);
                    setGovStatus(null);
                    setIsGovSubmitting(true);
                    try {
                      const hash = await writeContractAsync({
                        abi: QRYGENT_VAULT_ABI,
                        address: activeVaultAddress,
                        functionName: 'acceptOwnership',
                      });
                      if (publicClient) await publicClient.waitForTransactionReceipt({ hash });
                      setLastTxHash(hash);
                      setGovStatus('Ownership accepted. Your wallet is now the vault owner.');
                      await qc.invalidateQueries({ queryKey: ['vault'] });
                    } catch (err) {
                      setGovError(err instanceof Error ? err.message : 'acceptOwnership failed.');
                    } finally {
                      setIsGovSubmitting(false);
                    }
                  }}
                  className="px-3 py-1.5 bg-[#0D3B2E] text-[#D4F857] font-mono text-[11px] uppercase tracking-wider cursor-pointer disabled:opacity-45"
                >
                  Accept Ownership
                </button>
              ) : null}
            </div>
          ) : null}

          {govError ? <HumanizedVerdictCard error={govError} layer="SMART_CONTRACT" /> : null}
          {govStatus ? (
            <div className="p-3 bg-[#ECFDF5] border border-[#065F46]/30 text-xs text-[#065F46] font-mono">
              {govStatus}
            </div>
          ) : null}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Rotate Verifier Signer */}
            <div className="p-4 bg-[#F7F5F0] border border-[#141412]/10 space-y-2.5">
              <div className="font-mono text-[10px] uppercase tracking-wider text-[#141412] font-semibold">
                Rotate Verifier Signer
              </div>
              <input
                type="text"
                value={newVerifierInput}
                onChange={(e) => setNewVerifierInput(e.target.value)}
                placeholder="0x... new verifier address"
                className="w-full px-2.5 py-1.5 bg-white border border-[#141412]/20 font-mono text-xs"
              />
              <button
                type="button"
                disabled={!canExecuteOnChain || isNotVaultOwner || isGovSubmitting}
                onClick={async () => {
                  if (!activeVaultAddress || !isAddress(newVerifierInput.trim())) {
                    setGovError('Enter a valid 0x verifier address.');
                    return;
                  }
                  setGovError(null);
                  setGovStatus(null);
                  setIsGovSubmitting(true);
                  try {
                    const hash = await writeContractAsync({
                      abi: QRYGENT_VAULT_ABI,
                      address: activeVaultAddress,
                      functionName: 'setVerifierSigner',
                      args: [getAddress(newVerifierInput.trim())],
                    });
                    if (publicClient) await publicClient.waitForTransactionReceipt({ hash });
                    setLastTxHash(hash);
                    setNewVerifierInput('');
                    setGovStatus('Verifier signer rotated on-chain.');
                    await qc.invalidateQueries({ queryKey: ['vault'] });
                  } catch (err) {
                    setGovError(err instanceof Error ? err.message : 'setVerifierSigner failed.');
                  } finally {
                    setIsGovSubmitting(false);
                  }
                }}
                className="w-full py-2 bg-[#0D0E0D] text-[#B8F229] font-mono text-[11px] uppercase tracking-wider cursor-pointer disabled:opacity-45"
              >
                Update Verifier
              </button>
            </div>

            {/* Transfer Ownership (2-Step) */}
            <div className="p-4 bg-[#F7F5F0] border border-[#141412]/10 space-y-2.5">
              <div className="font-mono text-[10px] uppercase tracking-wider text-[#141412] font-semibold">
                Transfer Ownership (2-Step)
              </div>
              <input
                type="text"
                value={newOwnerInput}
                onChange={(e) => setNewOwnerInput(e.target.value)}
                placeholder="0x... new owner address"
                className="w-full px-2.5 py-1.5 bg-white border border-[#141412]/20 font-mono text-xs"
              />
              <button
                type="button"
                disabled={!canExecuteOnChain || isNotVaultOwner || isGovSubmitting}
                onClick={async () => {
                  if (!activeVaultAddress || !isAddress(newOwnerInput.trim())) {
                    setGovError('Enter a valid 0x owner address.');
                    return;
                  }
                  setGovError(null);
                  setGovStatus(null);
                  setIsGovSubmitting(true);
                  try {
                    const hash = await writeContractAsync({
                      abi: QRYGENT_VAULT_ABI,
                      address: activeVaultAddress,
                      functionName: 'transferOwnership',
                      args: [getAddress(newOwnerInput.trim())],
                    });
                    if (publicClient) await publicClient.waitForTransactionReceipt({ hash });
                    setLastTxHash(hash);
                    setNewOwnerInput('');
                    setGovStatus('Ownership transfer initiated. New owner must call Accept Ownership.');
                    await qc.invalidateQueries({ queryKey: ['vault'] });
                  } catch (err) {
                    setGovError(err instanceof Error ? err.message : 'transferOwnership failed.');
                  } finally {
                    setIsGovSubmitting(false);
                  }
                }}
                className="w-full py-2 bg-[#0D0E0D] text-[#B8F229] font-mono text-[11px] uppercase tracking-wider cursor-pointer disabled:opacity-45"
              >
                Initiate Transfer
              </button>
            </div>

            {/* Recover Excess Tokens */}
            <div className="p-4 bg-[#F7F5F0] border border-[#141412]/10 space-y-2.5">
              <div className="font-mono text-[10px] uppercase tracking-wider text-[#141412] font-semibold">
                Recover Excess Tokens
              </div>
              <input
                type="text"
                value={recoveryToInput}
                onChange={(e) => setRecoveryToInput(e.target.value)}
                placeholder={wallet.address ? `Default: ${truncateHex(wallet.address, 6, 4)}` : '0x... recipient'}
                className="w-full px-2.5 py-1.5 bg-white border border-[#141412]/20 font-mono text-xs"
              />
              <button
                type="button"
                disabled={!canExecuteOnChain || isNotVaultOwner || isGovSubmitting || !envConfig.tokenAddress}
                onClick={async () => {
                  const target = (recoveryToInput.trim() || wallet.address || '').trim();
                  if (!activeVaultAddress || !envConfig.tokenAddress || !isAddress(target)) {
                    setGovError('Enter a valid 0x recovery recipient address.');
                    return;
                  }
                  setGovError(null);
                  setGovStatus(null);
                  setIsGovSubmitting(true);
                  try {
                    const hash = await writeContractAsync({
                      abi: QRYGENT_VAULT_ABI,
                      address: activeVaultAddress,
                      functionName: 'recoverExcessToken',
                      args: [envConfig.tokenAddress, getAddress(target)],
                    });
                    if (publicClient) await publicClient.waitForTransactionReceipt({ hash });
                    setLastTxHash(hash);
                    setRecoveryToInput('');
                    setGovStatus('Excess unaccounted tokens swept without touching vault balances.');
                    await qc.invalidateQueries({ queryKey: ['vault'] });
                  } catch (err) {
                    setGovError(err instanceof Error ? err.message : 'recoverExcessToken failed.');
                  } finally {
                    setIsGovSubmitting(false);
                  }
                }}
                className="w-full py-2 border border-[#141412] bg-white text-[#141412] hover:bg-[#ECEAE3] font-mono text-[11px] uppercase tracking-wider cursor-pointer disabled:opacity-45"
              >
                Sweep Excess {tokenSymbol}
              </button>
            </div>
          </div>
        </LedgerCard>
      ) : null}

      {/* Vault Activity / Setup Notice */}
      {vaultQuery.data?.status === 'unconfigured' ? (
        <UnavailableIntegrationCard
          title="Vault Contract Not Configured"
          reason={vaultQuery.data.reason}
          missing={vaultQuery.data.missing}
        />
      ) : null}
    </div>
  );
}

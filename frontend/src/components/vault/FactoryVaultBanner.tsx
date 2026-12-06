import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  ExternalLink,
  Factory,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  decodeEventLog,
  getAddress,
  isAddress,
  zeroAddress,
  type Address,
  type Hex,
} from 'viem';
import { usePublicClient, useWriteContract } from 'wagmi';
import { buildExplorerAddressUrl, buildExplorerTxUrl } from '../../config/chain';
import { envConfig } from '../../config/env';
import { truncateHex } from '../../domain/units';
import {
  useUserFactoryVaults,
  useVaultSummary,
  useVerifierHealth,
  useWalletNetwork,
} from '../../hooks/useQrygentData';
import {
  setActiveVaultAddress,
  useActiveVaultAddress,
} from '../../services/contracts/activeVaultStore';
import {
  fetchUserFactoryVaults,
  QRYGENT_VAULT_ABI,
  QRYGENT_VAULT_FACTORY_ABI,
} from '../../services/contracts/vaultInterface';

export function FactoryVaultBanner() {
  const qc = useQueryClient();
  const wallet = useWalletNetwork();
  const activeVault = useActiveVaultAddress();
  const vaultQuery = useVaultSummary();
  const userVaultsQuery = useUserFactoryVaults();
  const healthQuery = useVerifierHealth();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();

  const [isDeploying, setIsDeploying] = useState(false);
  const [isSyncingVerifier, setIsSyncingVerifier] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastTxHash, setLastTxHash] = useState<Hex | null>(null);

  if (!envConfig.factoryAddress) {
    return null;
  }

  const vaultData = vaultQuery.data?.status === 'ready' ? vaultQuery.data.data : null;
  const userVaults = userVaultsQuery.data ?? [];

  const isVaultOwner = Boolean(
    wallet.address &&
      vaultData?.ownerAddress &&
      wallet.address.toLowerCase() === vaultData.ownerAddress.toLowerCase(),
  );

  const rawLiveVerifier = healthQuery.data?.details?.verifierAddress;
  const liveVerifierAddress: Address | null =
    typeof rawLiveVerifier === 'string' && isAddress(rawLiveVerifier)
      ? getAddress(rawLiveVerifier)
      : null;

  const vaultVerifierMismatch = Boolean(
    isVaultOwner &&
      activeVault &&
      liveVerifierAddress &&
      vaultData?.verifierSigner &&
      vaultData.verifierSigner.toLowerCase() !== liveVerifierAddress.toLowerCase(),
  );

  const canTransact = Boolean(
    wallet.isConnected && wallet.isSupportedChain && envConfig.factoryAddress,
  );

  const refreshVaultState = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['factory'] }),
      qc.invalidateQueries({ queryKey: ['vault'] }),
      qc.invalidateQueries({ queryKey: ['mandates'] }),
      qc.invalidateQueries({ queryKey: ['payments'] }),
      qc.invalidateQueries({ queryKey: ['security', 'smart-contract'] }),
    ]);
  };

  const handleDeployPersonalVault = async () => {
    if (!envConfig.factoryAddress || !wallet.address) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setLastTxHash(null);
    setIsDeploying(true);

    try {
      const verifierArg = liveVerifierAddress ?? zeroAddress;
      setStatusMessage('Awaiting MetaMask signature to deploy your personal QrygentVault…');

      const hash = await writeContractAsync({
        abi: QRYGENT_VAULT_FACTORY_ABI,
        address: envConfig.factoryAddress,
        functionName: 'createVault',
        args: [verifierArg],
      });

      setLastTxHash(hash);
      setStatusMessage('Deploying QrygentVault on QDay Aevum…');

      let deployedVault: Address | null = null;
      if (publicClient) {
        const receipt = await publicClient.waitForTransactionReceipt({ hash });
        for (const log of receipt.logs) {
          if (log.address.toLowerCase() !== envConfig.factoryAddress.toLowerCase()) continue;
          try {
            const decoded = decodeEventLog({
              abi: QRYGENT_VAULT_FACTORY_ABI,
              data: log.data,
              topics: log.topics,
            });
            if (decoded.eventName === 'VaultCreated' && decoded.args?.vault) {
              deployedVault = getAddress(decoded.args.vault);
              break;
            }
          } catch {
            // Skip unrelated logs
          }
        }
      }

      if (!deployedVault) {
        const updatedList = await fetchUserFactoryVaults(wallet.address);
        deployedVault = updatedList[0] ?? null;
      }

      if (deployedVault) {
        setActiveVaultAddress(deployedVault);
        setStatusMessage(
          `Personal QrygentVault deployed at ${truncateHex(deployedVault, 8, 6)} and set active!`,
        );
      } else {
        setStatusMessage('Personal vault deployed! Click Refresh if it does not appear immediately.');
      }

      await refreshVaultState();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to deploy personal vault via factory.',
      );
      setStatusMessage(null);
    } finally {
      setIsDeploying(false);
    }
  };

  const handleSyncVerifierSigner = async () => {
    if (!activeVault || !liveVerifierAddress) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setLastTxHash(null);
    setIsSyncingVerifier(true);

    try {
      setStatusMessage(
        `Updating vault verifierSigner to ${truncateHex(liveVerifierAddress, 6, 4)}…`,
      );
      const hash = await writeContractAsync({
        abi: QRYGENT_VAULT_ABI,
        address: activeVault,
        functionName: 'setVerifierSigner',
        args: [liveVerifierAddress],
      });
      setLastTxHash(hash);
      if (publicClient) {
        await publicClient.waitForTransactionReceipt({ hash });
      }
      setStatusMessage(
        `Vault verifierSigner synced to ${truncateHex(liveVerifierAddress, 6, 4)}. Ready for on-chain settlement!`,
      );
      await refreshVaultState();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to update verifierSigner.');
      setStatusMessage(null);
    } finally {
      setIsSyncingVerifier(false);
    }
  };

  const selectableVaults: Array<{ address: Address; label: string }> = [
    ...userVaults.map((addr, idx) => ({
      address: addr,
      label: `My Vault #${userVaults.length - idx} (${truncateHex(addr, 6, 4)}) · You Own`,
    })),
  ];
  if (
    envConfig.vaultAddress &&
    !selectableVaults.some(
      (v) => v.address.toLowerCase() === envConfig.vaultAddress!.toLowerCase(),
    )
  ) {
    selectableVaults.push({
      address: envConfig.vaultAddress,
      label: `Default Shared Vault (${truncateHex(envConfig.vaultAddress, 6, 4)})`,
    });
  }

  const factoryUrl = buildExplorerAddressUrl(envConfig.factoryAddress);
  const txUrl = lastTxHash ? buildExplorerTxUrl(lastTxHash) : null;

  return (
    <div
      data-tour="factory-vault-banner"
      data-tour-vault-owner={isVaultOwner ? '1' : '0'}
      className="p-4 sm:p-5 bg-[#FFFFFF] border border-[#0D3B2E]/25 rounded-[2px] space-y-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#0D3B2E] font-semibold flex items-center gap-1.5">
            <Factory className="w-3.5 h-3.5" />
            Multi-User Vault Factory · Self-Serve Custody
          </div>
          <h2 className="font-display text-base sm:text-lg font-semibold text-[#0E1012]">
            {isVaultOwner
              ? 'You Own the Active QrygentVault'
              : userVaults.length > 0
                ? 'Switch to Your Personal QrygentVault'
                : 'Deploy Your Own QrygentVault in 1 Click'}
          </h2>
          <p className="text-xs text-[#56595C] leading-relaxed max-w-2xl">
            {isVaultOwner ? (
              <>
                Deposits, withdrawals, spending rules, and verifier updates are unlocked for your
                connected wallet on{' '}
                <code className="text-[#0E1012]">
                  {activeVault ? truncateHex(activeVault, 6, 4) : '—'}
                </code>
                .
              </>
            ) : (
              <>
                Each wallet can deploy its own isolated <code>QrygentVault</code> via{' '}
                {factoryUrl ? (
                  <a
                    href={factoryUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="underline text-[#0D3B2E] font-mono"
                  >
                    Factory {truncateHex(envConfig.factoryAddress, 6, 4)}
                  </a>
                ) : (
                  <code>{truncateHex(envConfig.factoryAddress, 6, 4)}</code>
                )}
                , pre-paired with your live PQC verifier so you own all deposits and rules.
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectableVaults.length > 1 ? (
            <select
              aria-label="Select active QrygentVault"
              value={activeVault ?? ''}
              onChange={(e) => {
                const chosen = e.target.value;
                if (chosen && isAddress(chosen)) {
                  const normalized = getAddress(chosen);
                  if (
                    envConfig.vaultAddress &&
                    normalized.toLowerCase() === envConfig.vaultAddress.toLowerCase()
                  ) {
                    setActiveVaultAddress(null);
                  } else {
                    setActiveVaultAddress(normalized);
                  }
                  void refreshVaultState();
                }
              }}
              className="px-2.5 py-2 border border-[#E2DFD7] bg-[#F7F6F2] font-mono text-[11px] text-[#0E1012] rounded-[2px]"
            >
              {selectableVaults.map((item) => (
                <option key={item.address} value={item.address}>
                  {item.label}
                </option>
              ))}
            </select>
          ) : null}

          {!isVaultOwner && userVaults.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                setActiveVaultAddress(userVaults[0]!);
                void refreshVaultState();
              }}
              className="px-3.5 py-2 border border-[#0D3B2E] bg-[#ECFDF5] text-[#0D3B2E] hover:bg-[#0D3B2E] hover:text-[#D4F857] font-mono text-[11px] font-semibold uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer transition-colors rounded-[2px]"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Use My Vault ({truncateHex(userVaults[0]!, 5, 4)})
            </button>
          ) : null}

          <button
            type="button"
            onClick={handleDeployPersonalVault}
            disabled={!canTransact || isDeploying}
            className="px-4 py-2 bg-[#0D3B2E] text-[#D4F857] hover:bg-[#0A2E24] font-mono text-[11px] font-semibold uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed rounded-[2px]"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {isDeploying
              ? 'Deploying Vault…'
              : userVaults.length > 0
                ? 'Deploy New Vault'
                : 'Deploy My Own Vault (1 Click)'}
          </button>
        </div>
      </div>

      {vaultVerifierMismatch && liveVerifierAddress ? (
        <div className="p-3 bg-[#B45309]/10 border border-[#B45309]/40 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="text-[#141412]">
            <span className="font-mono text-[10px] uppercase tracking-wider font-semibold text-[#B45309] block">
              Verifier Signer Sync Recommended
            </span>
            <span className="text-[#56595C]">
              This vault currently expects verifier{' '}
              <code>{truncateHex(vaultData?.verifierSigner ?? '', 6, 4)}</code>, while your live
              PQC service signs as <code>{truncateHex(liveVerifierAddress, 6, 4)}</code>.
            </span>
          </div>
          <button
            type="button"
            onClick={handleSyncVerifierSigner}
            disabled={isSyncingVerifier}
            className="px-3 py-1.5 bg-[#0D3B2E] text-[#D4F857] font-mono text-[10px] font-semibold uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 rounded-[2px]"
          >
            <RefreshCw className={`w-3 h-3 ${isSyncingVerifier ? 'animate-spin' : ''}`} />
            {isSyncingVerifier ? 'Syncing…' : 'Sync Verifier Signer'}
          </button>
        </div>
      ) : null}

      {statusMessage ? (
        <div className="p-2.5 bg-[#ECFDF5] border border-[#065F46]/30 text-xs text-[#065F46] flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-mono">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            {statusMessage}
          </span>
          {txUrl ? (
            <a
              href={txUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-mono underline"
            >
              Explorer <ExternalLink className="w-3 h-3" />
            </a>
          ) : null}
        </div>
      ) : null}

      {errorMessage ? (
        <div className="p-2.5 bg-[#C92A2A]/10 border border-[#C92A2A]/40 text-xs text-[#C92A2A]">
          {errorMessage}
        </div>
      ) : null}
    </div>
  );
}

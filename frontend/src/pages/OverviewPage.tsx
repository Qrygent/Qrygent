import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  CircleDashed,
  ExternalLink,
  KeyRound,
  ShieldCheck,
  Vault,
  Wallet,
} from 'lucide-react';
import { buildExplorerTxUrl } from '../config/chain';
import { envConfig } from '../config/env';
import { formatBaseUnits, truncateHex } from '../domain/units';
import { VAULT_CONTRACT_INTEGRATION } from '../services/contracts/vaultInterface';
import { useActiveVaultAddress } from '../services/contracts/activeVaultStore';
import { FactoryVaultBanner } from '../components/vault/FactoryVaultBanner';
import {
  useActiveVaultAddress,
  useAgents,
  useMandates,
  usePayments,
  useSecurityEvents,
  useVaultSummary,
  useVerifierHealth,
  useWalletNetwork,
} from '../hooks/useQrygentData';
import {
  DualStageAuthPipeline,
  IDLE_PIPELINE_STATE,
} from '../components/pqc/DualStageAuthPipeline';
import {
  LedgerCard,
  PqcDarkCard,
  SectionHeader,
  TestnetAssetBadge,
  TrustModelNotice,
  UnavailableIntegrationCard,
  ZoneBadge,
} from '../components/primitives/AtelierPrimitives';

export function OverviewPage() {
  const wallet = useWalletNetwork();
  const activeVaultAddress = useActiveVaultAddress();
  const healthQuery = useVerifierHealth();
  const vaultQuery = useVaultSummary();
  const agentsQuery = useAgents();
  const mandatesQuery = useMandates();
  const paymentsQuery = usePayments();
  const { verifierEvents, contractEvents } = useSecurityEvents();

  const vault = vaultQuery.data;
  const health = healthQuery.data;
  const vaultReady = Boolean(
    envConfig.capabilities.hasVaultConfig &&
    VAULT_CONTRACT_INTEGRATION.abiReady &&
    vault?.status === 'ready',
  );
  const verifierOnline = health?.status === 'healthy';

  const pipelineState = {
    ...IDLE_PIPELINE_STATE,
    stage3VerifierSig: verifierOnline
      ? ('idle' as const)
      : health?.status === 'unreachable'
        ? ('rejected' as const)
        : ('unavailable' as const),
    stage4FreshnessMandate: verifierOnline ? ('idle' as const) : ('unavailable' as const),
    stage5Eip712Attestation: verifierOnline ? ('idle' as const) : ('unavailable' as const),
    stage6ContractEnforce: vaultReady ? ('idle' as const) : ('unavailable' as const),
    stage7Settlement: vaultReady ? ('idle' as const) : ('unavailable' as const),
    summaryNote:
      verifierOnline && vaultReady
        ? `Verifier Online · QrygentVault Live (Chain ${envConfig.chainId})`
        : verifierOnline
          ? 'Verifier Online · Configure Vault Env'
          : vaultReady
            ? 'Vault Live · Start PQC Verifier'
            : 'Awaiting Live Verifier & Vault Contract',
  };

  const agentCount = agentsQuery.data?.status === 'ready' ? agentsQuery.data.data.length : 0;
  const mandateCount = mandatesQuery.data?.status === 'ready' ? mandatesQuery.data.data.length : 0;
  const paymentCount = paymentsQuery.data?.status === 'ready' ? paymentsQuery.data.data.length : 0;
  const hasVaultLiquidity = Boolean(vault?.status === 'ready' && vault.data.totalBalance > 0n);

  const handleQuickConnect = () => {
    const primary = wallet.connectors[0];
    if (primary) {
      wallet.connect({ connector: primary });
    }
  };

  const liveSetupSteps = [
    {
      step: '01',
      title: 'Connect MetaMask to QDay Aevum (44005)',
      done: wallet.isSupportedChain,
      detail: wallet.isSupportedChain
        ? `Connected as ${truncateHex(wallet.address ?? '', 6, 4)} on Chain ${envConfig.chainId}.`
        : 'Connect your EVM wallet on QDay Aevum Testnet and claim free tQDAY & tUSD8 from the faucet.',
      primaryAction: wallet.isSupportedChain ? null : (
        <button
          type="button"
          onClick={handleQuickConnect}
          disabled={wallet.isConnecting || wallet.connectors.length === 0}
          className="px-3 py-1.5 bg-[#0D3B2E] text-[#D4F857] hover:bg-[#0A2E24] font-mono text-[10px] font-semibold uppercase tracking-wider cursor-pointer disabled:opacity-50 rounded-[2px]"
        >
          {wallet.isConnecting ? 'Connecting…' : 'Connect Wallet'}
        </button>
      ),
      secondaryLink: (
        <a
          href="https://faucet.qday.info/en"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-[#0D3B2E] hover:underline"
        >
          Claim tQDAY &amp; tUSD8 Faucet
          <ExternalLink className="w-3 h-3" />
        </a>
      ),
    },
    {
      step: '02',
      title: 'Deposit tUSD8 & Create an AI Spending Rule',
      done: hasVaultLiquidity && mandateCount > 0,
      detail:
        vault?.status === 'ready'
          ? `Vault holds ${formatBaseUnits(vault.data.totalBalance, vault.data.tokenDecimals)} ${vault.data.tokenSymbol} · ${mandateCount} active mandate(s) on-chain.`
          : 'Deposit test tUSD8 into QrygentVault and configure your first AI spending mandate.',
      primaryAction: (
        <Link
          to="/app/vault"
          className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider font-semibold text-[#0D3B2E] hover:underline"
        >
          Open Vault &amp; Rules
          <ArrowRight className="w-3 h-3" />
        </Link>
      ),
      secondaryLink: (
        <Link
          to="/app/mandates"
          className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-[#56595C] hover:text-[#0E1012] hover:underline"
        >
          Create Spending Rule
        </Link>
      ),
    },
    {
      step: '03',
      title: 'Inspect Signatures & Test Policy Violations',
      done: paymentCount > 0 || agentCount > 0,
      detail:
        paymentCount > 0
          ? `${paymentCount} payment(s) settled on-chain · ${agentCount} ML-DSA-65 agent key(s) registered.`
          : 'Open Payment Inspector to run a 1-click real ML-DSA-65 payment and simulated tampering/replay attacks.',
      primaryAction: (
        <Link
          to="/app/payments"
          className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider font-semibold text-[#0D3B2E] hover:underline"
        >
          Open Payment Inspector
          <ArrowRight className="w-3 h-3" />
        </Link>
      ),
      secondaryLink: (
        <Link
          to="/app/agents"
          className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-[#56595C] hover:text-[#0E1012] hover:underline"
        >
          Agent ID Cards ({agentCount})
        </Link>
      ),
    },
  ];

  const readinessItems = [
    {
      label: 'EVM Wallet (Connected)',
      ready: wallet.isSupportedChain,
      detail: wallet.isConnected
        ? wallet.isWrongChain
          ? `Wrong chain (${wallet.activeChainId})`
          : `Connected (${truncateHex(wallet.address ?? '', 4, 4)})`
        : 'Click Connect in sidebar',
    },
    {
      label: 'Target Testnet RPC',
      ready: envConfig.capabilities.hasChainConfig,
      detail: envConfig.capabilities.hasChainConfig
        ? `QDay Aevum (${envConfig.chainId})`
        : 'Missing VITE_CHAIN_ID / VITE_RPC_URL',
    },
    {
      label: 'Vault Smart Contract',
      ready: Boolean(envConfig.capabilities.hasChainConfig && activeVaultAddress && VAULT_CONTRACT_INTEGRATION.abiReady),
      detail: activeVaultAddress
        ? `Live (${activeVaultAddress.slice(0, 6)}…${activeVaultAddress.slice(-4)})`
        : 'Missing VITE_VAULT_ADDRESS',
    },
    {
      label: 'PQC Verifier Service',
      ready: verifierOnline,
      detail: verifierOnline
        ? `Online (${health?.latencyMs ?? 0}ms)`
        : health?.status === 'unconfigured'
          ? 'Missing VITE_PQC_SERVICE_BASE_URL'
          : 'Offline / Unreachable',
    },
  ];

  return (
    <div className="space-y-8">
      <SectionHeader
        index="01"
        eyebrow="Control & Observability Surface"
        title="Vault & Authorization Overview"
        description="Real-time on-chain balances from QrygentVault, your connected wallet balance, registered ML-DSA-65 agent identities, and step-by-step payment authorization."
        actions={
          <>
            <Link
              to="/app/payments"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 border border-[#E2DFD7] bg-white text-xs font-mono uppercase tracking-wider text-[#0E1012] hover:border-[#0E1012] transition-colors rounded-[2px]"
            >
              Payment Inspector
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
            <Link
              to="/app/mandates"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#0D3B2E] text-[#D4F857] text-xs font-mono font-semibold uppercase tracking-wider hover:bg-[#0A2E24] transition-colors rounded-[2px]"
            >
              + Create Spending Rule
            </Link>
          </>
        }
      />

      {/* Interactive 3-Step Live Setup Bar */}
      <FactoryVaultBanner />

      <section aria-label="Three-step live setup bar" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#0D3B2E] font-semibold">
            3-Step Live Setup Bar · Real QDay Aevum State
          </span>
          <span className="font-mono text-[10px] text-[#56595C]">
            Updates live from connected MetaMask, QrygentVault &amp; PQC Verifier
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {liveSetupSteps.map((s) => (
            <div
              key={s.step}
              className={`p-5 bg-[#FFFFFF] border rounded-[2px] flex flex-col justify-between gap-4 transition-colors ${s.done ? 'border-[#0D3B2E]/40' : 'border-[#E2DFD7]'
                }`}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider">
                  <span className={s.done ? 'text-[#0D3B2E] font-semibold' : 'text-[#56595C]'}>
                    STEP {s.step}
                  </span>
                  {s.done ? (
                    <span className="inline-flex items-center gap-1 text-[#0D3B2E] font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Ready
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[#56595C]">
                      <CircleDashed className="w-3.5 h-3.5" />
                      Action Needed
                    </span>
                  )}
                </div>
                <h2 className="font-display text-lg font-semibold text-[#0E1012] leading-snug">
                  {s.title}
                </h2>
                <p className="text-xs text-[#56595C] leading-relaxed">{s.detail}</p>
              </div>

              <div className="pt-3 border-t border-[#E2DFD7] flex flex-wrap items-center justify-between gap-2">
                {s.primaryAction}
                {s.secondaryLink}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Sculptural Hero Ledger Strip — Clearly Separating Vault vs. Wallet */}
      <section
        aria-label="Vault and wallet live balances"
        className="grid grid-cols-1 lg:grid-cols-12 gap-4"
      >
        <LedgerCard className="lg:col-span-7 p-6 flex flex-col justify-between gap-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#5F5E56]">
              Live On-Chain Balances · Vault Contract vs. Your Wallet
            </span>
            <TestnetAssetBadge />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            {/* Vault Contract Balance */}
            <div className="space-y-2">
              <div className="font-mono text-[10px] uppercase tracking-wider text-[#5F5E56] flex items-center gap-1.5">
                <Vault className="w-3.5 h-3.5 text-[#141412]" />
                Deposited Across All Vaults
              </div>
              {vault?.status === 'ready' ? (
                <>
                  <div className="flex items-baseline gap-2.5">
                    <span className="font-mono text-4xl font-light tracking-tight text-[#141412] tabular-nums">
                      {formatBaseUnits(vault.data.allVaultsTotalBalance, vault.data.tokenDecimals)}
                    </span>
                    <span className="font-mono text-xs uppercase px-2 py-0.5 bg-[#141412] text-[#F7F5F0]">
                      {vault.data.tokenSymbol}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#5F5E56] leading-snug">
                    Combined TVL across <strong>{vault.data.allVaultsCount}</strong>{' '}
                    {vault.data.allVaultsCount === 1 ? 'vault' : 'vaults'} · Active vault{' '}
                    <code className="text-[#141412]">
                      {activeVaultAddress ? truncateHex(activeVaultAddress, 6, 4) : '—'}
                    </code>{' '}
                    holds{' '}
                    <strong>
                      {formatBaseUnits(vault.data.totalBalance, vault.data.tokenDecimals)}{' '}
                      {vault.data.tokenSymbol}
                    </strong>
                    .
                  </p>
                </>
              ) : (
                <>
                  <div className="flex items-baseline gap-2.5">
                    <span className="font-mono text-4xl font-light text-[#141412]/35">—</span>
                    <ZoneBadge tone="warning">Vault Contract Unconfigured</ZoneBadge>
                  </div>
                  <p className="text-[11px] text-[#56595C]">
                    Configure verified testnet addresses in{' '}
                    <Link to="/app/settings" className="underline text-[#0E1012]">
                      System Diagnostics
                    </Link>
                    .
                  </p>
                </>
              )}
            </div>

            {/* Connected Personal Wallet Balance */}
            <div className="space-y-2 sm:border-l sm:border-[#141412]/10 sm:pl-6">
              <div className="font-mono text-[10px] uppercase tracking-wider text-[#5F5E56] flex items-center gap-1.5">
                <Wallet className="w-3.5 h-3.5 text-[#2E4A00]" />
                In Your Connected Wallet
              </div>
              {wallet.tokenBalance.enabled &&
                wallet.tokenBalance.rawBalance !== undefined &&
                wallet.tokenBalance.decimals !== undefined ? (
                <>
                  <div className="flex items-baseline gap-2.5">
                    <span className="font-mono text-4xl font-light tracking-tight text-[#141412] tabular-nums">
                      {formatBaseUnits(
                        wallet.tokenBalance.rawBalance,
                        wallet.tokenBalance.decimals,
                      )}
                    </span>
                    <span className="font-mono text-xs uppercase px-2 py-0.5 bg-[#ECEAE3] text-[#141412] border border-[#141412]/15">
                      {wallet.tokenBalance.symbol ?? 'tUSD8'}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#5F5E56] leading-snug">
                    Gas balance:{' '}
                    <strong className="font-mono text-[#141412]">
                      {wallet.nativeBalance.rawBalance !== undefined
                        ? `${formatBaseUnits(wallet.nativeBalance.rawBalance, wallet.nativeBalance.decimals, 4)} ${wallet.nativeBalance.symbol}`
                        : '—'}
                    </strong>{' '}
                    · Go to{' '}
                    <Link to="/app/vault" className="underline text-[#0D3B2E] font-medium">
                      Vault &amp; Spending Rules
                    </Link>{' '}
                    to deposit.
                  </p>
                </>
              ) : (
                <>
                  <div className="font-mono text-4xl font-light text-[#141412]/35">—</div>
                  <p className="text-[11px] text-[#5F5E56] leading-snug">
                    {wallet.isConnected
                      ? wallet.isWrongChain
                        ? `Switch wallet to Chain ${envConfig.chainId} to read live wallet balance.`
                        : 'Loading wallet token balance from RPC…'
                      : 'Connect your EVM wallet in the left sidebar to see your real tUSD8 & tQDAY balance.'}
                  </p>
                </>
              )}
            </div>
          </div>

          {/* Vault Accounting Breakdown */}
          <div className="grid grid-cols-3 gap-4 pt-4 border-t border-[#141412]/10 font-mono text-xs">
            <div>
              <div className="text-[10px] uppercase text-[#5F5E56]">Vault Available</div>
              <div className="font-semibold mt-1 text-[#141412]">
                {vault?.status === 'ready'
                  ? `${formatBaseUnits(vault.data.availableBudget, vault.data.tokenDecimals)} ${vault.data.tokenSymbol}`
                  : '—'}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-[#5F5E56]">Mandate Committed</div>
              <div className="font-semibold mt-1 text-[#141412]">
                {vault?.status === 'ready'
                  ? `${formatBaseUnits(vault.data.committedBudget, vault.data.tokenDecimals)} ${vault.data.tokenSymbol}`
                  : '—'}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-[#5F5E56]">Total Paid Out</div>
              <div className="font-semibold mt-1 text-[#141412]">
                {vault?.status === 'ready'
                  ? `${formatBaseUnits(vault.data.totalSpent, vault.data.tokenDecimals)} ${vault.data.tokenSymbol}`
                  : '—'}
              </div>
            </div>
          </div>
        </LedgerCard>

        {/* Live Integration Readiness Spine Card */}
        <PqcDarkCard className="lg:col-span-5 p-6 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#262924]">
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#B8F229]">
              Live Integration Readiness
            </span>
            <Link
              to="/app/settings"
              className="font-mono text-[10px] uppercase text-[#98A09E] hover:text-[#F4F3EE] underline"
            >
              Diagnostics
            </Link>
          </div>

          <ul className="divide-y divide-[#262924]">
            {readinessItems.map((item) => (
              <li key={item.label} className="py-2.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  {item.ready ? (
                    <CheckCircle2 className="w-4 h-4 text-[#B8F229] shrink-0" />
                  ) : (
                    <CircleDashed className="w-4 h-4 text-[#9C9A91] shrink-0" />
                  )}
                  <span className="text-xs font-medium text-[#F4F1EA] truncate">{item.label}</span>
                </div>
                <span className="font-mono text-[10px] text-[#9C9A91] text-right shrink-0">
                  {item.detail}
                </span>
              </li>
            ))}
          </ul>

          <div className="pt-2 border-t border-[#23292B] font-mono text-[10px] text-[#98A09E] flex items-center justify-between">
            <span>LIVE ON-CHAIN TELEMETRY</span>
            <span className="text-[#D4F857]">FAIL-CLOSED</span>
          </div>
        </PqcDarkCard>
      </section>

      {/* Secondary Metrics Row */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4" aria-label="Platform counters">
        <LedgerCard className="p-5 space-y-2">
          <div className="flex items-center justify-between text-[#5F5E56]">
            <span className="font-mono text-[10px] uppercase tracking-wider">Registered Agents</span>
            <KeyRound className="w-4 h-4" />
          </div>
          <div className="font-mono text-2xl font-semibold text-[#141412]">
            {agentsQuery.data?.status === 'ready' ? agentsQuery.data.data.length : '—'}
          </div>
          <p className="text-[11px] text-[#5F5E56]">
            {agentsQuery.data?.status === 'ready'
              ? 'Bound to ML-DSA-65 public keys'
              : 'Connect PQC verifier to read registered keys'}
          </p>
        </LedgerCard>

        <LedgerCard className="p-5 space-y-2">
          <div className="flex items-center justify-between text-[#5F5E56]">
            <span className="font-mono text-[10px] uppercase tracking-wider">Active Mandates</span>
            <Vault className="w-4 h-4" />
          </div>
          <div className="font-mono text-2xl font-semibold text-[#141412]">
            {mandatesQuery.data?.status === 'ready' ? mandatesQuery.data.data.length : '—'}
          </div>
          <p className="text-[11px] text-[#5F5E56]">
            {mandatesQuery.data?.status === 'ready'
              ? 'Enforced independently on-chain'
              : 'Configure Vault env to read mandates'}
          </p>
        </LedgerCard>

        <LedgerCard className="p-5 space-y-2">
          <div className="flex items-center justify-between text-[#5F5E56]">
            <span className="font-mono text-[10px] uppercase tracking-wider">
              Authorization Service
            </span>
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div className="font-mono text-2xl font-semibold text-[#141412] uppercase">
            {health?.status ?? 'Checking'}
          </div>
          <p className="text-[11px] text-[#5F5E56] truncate">
            {health?.message ??
              (health?.status === 'healthy'
                ? `HTTP ${health.httpStatus} · ${health.latencyMs}ms`
                : 'Probing /v1/health')}
          </p>
        </LedgerCard>
      </section>

      {/* Dual-Zone Authorization Pipeline */}
      <DualStageAuthPipeline state={pipelineState} />

      {/* Recent Payments & Security Split */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-mono text-xs uppercase tracking-widest text-[#141412] font-semibold">
              Recent Payments
            </h2>
            <Link to="/app/payments" className="font-mono text-[11px] underline text-[#56595C]">
              Open Payment Inspector
            </Link>
          </div>
          {paymentsQuery.data?.status === 'ready' ? (
            paymentsQuery.data.data.length === 0 ? (
              <LedgerCard className="p-5 text-xs text-[#5F5E56]">
                Connected to QrygentVault. Zero payments executed on-chain yet.
              </LedgerCard>
            ) : (
              <LedgerCard className="divide-y divide-[#141412]/10">
                {paymentsQuery.data.data.slice(0, 4).map((p) => {
                  const url = p.txHash ? buildExplorerTxUrl(p.txHash) : null;
                  return (
                    <div key={p.id} className="p-3.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-mono text-xs font-semibold text-[#141412]">
                          {formatBaseUnits(p.amount, p.tokenDecimals)} {p.tokenSymbol} →{' '}
                          {truncateHex(p.recipient, 6, 4)}
                        </div>
                        <div className="font-mono text-[10px] text-[#5F5E56]">
                          Mandate {truncateHex(p.mandateId, 6, 4)} · ML-DSA-65
                        </div>
                      </div>
                      {p.txHash && url ? (
                        <a
                          href={url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-[10px] text-[#2B59C3] hover:underline shrink-0"
                        >
                          {truncateHex(p.txHash, 4, 4)} <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <ZoneBadge tone="vault">Settled</ZoneBadge>
                      )}
                    </div>
                  );
                })}
              </LedgerCard>
            )
          ) : paymentsQuery.data?.status === 'unconfigured' ? (
            <UnavailableIntegrationCard
              compact
              title="On-Chain Payment History Pending"
              reason={paymentsQuery.data.reason}
              missing={paymentsQuery.data.missing}
              owner={paymentsQuery.data.owner}
            />
          ) : null}
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-mono text-xs uppercase tracking-widest text-[#141412] font-semibold">
              Recent Security Events
            </h2>
            <Link to="/app/security" className="font-mono text-[11px] underline text-[#56595C]">
              Open Security &amp; Benchmarks
            </Link>
          </div>
          {verifierEvents.data?.status === 'ready' && verifierEvents.data.data.length > 0 ? (
            <LedgerCard className="divide-y divide-[#141412]/10">
              {verifierEvents.data.data.slice(0, 4).map((evt) => (
                <div key={evt.id} className="p-3.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <ZoneBadge
                      tone={
                        evt.severity === 'critical' || evt.severity === 'high'
                          ? 'error'
                          : evt.severity === 'medium'
                            ? 'warning'
                            : 'vault'
                      }
                    >
                      {evt.code}
                    </ZoneBadge>
                    <span className="font-mono text-[10px] text-[#5F5E56]">PQC Verifier</span>
                  </div>
                  <p className="text-xs text-[#141412]">{evt.summary}</p>
                </div>
              ))}
            </LedgerCard>
          ) : contractEvents.data?.status === 'ready' && contractEvents.data.data.length > 0 ? (
            <LedgerCard className="divide-y divide-[#141412]/10">
              {contractEvents.data.data.slice(0, 4).map((evt) => (
                <div key={evt.id} className="p-3.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <ZoneBadge tone="vault">{evt.code}</ZoneBadge>
                    <span className="font-mono text-[10px] text-[#5F5E56]">Smart Contract</span>
                  </div>
                  <p className="text-xs text-[#141412]">{evt.summary}</p>
                </div>
              ))}
            </LedgerCard>
          ) : verifierEvents.data?.status === 'ready' && contractEvents.data?.status === 'ready' ? (
            <LedgerCard className="p-5 text-xs text-[#5F5E56]">
              Connected to both PQC Verifier and QrygentVault. Zero security events recorded yet.
            </LedgerCard>
          ) : verifierEvents.data?.status === 'unconfigured' ||
            verifierEvents.data?.status === 'error' ||
            contractEvents.data?.status === 'unconfigured' ? (
            <UnavailableIntegrationCard
              compact
              title="Security Event Feeds Offline"
              reason="Connect the Qrygent verification service and QDay Aevum vault configuration to stream off-chain ML-DSA-65 rejections and on-chain mandate events."
              missing={[
                'Active verification service endpoint (Layer 1)',
                'Configured QrygentVault contract network (Layer 2)',
              ]}
            />
          ) : null}
        </div>
      </section>

      <TrustModelNotice />
    </div>
  );
}

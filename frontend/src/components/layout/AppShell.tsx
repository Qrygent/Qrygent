import { useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Cpu,
  KeyRound,
  LayoutGrid,
  LogOut,
  Menu,
  RefreshCw,
  Settings,
  ShieldCheck,
  Vault,
  Wallet,
  X,
} from 'lucide-react';
import { envConfig } from '../../config/env';
import { addTargetChainToWallet } from '../../config/chain';
import { formatBaseUnits, truncateHex } from '../../domain/units';
import { useVaultSummary, useVerifierHealth, useWalletNetwork } from '../../hooks/useQrygentData';
import { QrygentMark } from '../brand/QrygentMark';
import { GuidedSetupCompanion } from '../onboarding/GuidedSetupCompanion';
import { TestnetAssetBadge } from '../primitives/AtelierPrimitives';

interface NavItem {
  to: string;
  matchPrefixes: string[];
  index: string;
  label: string;
  subtitle: string;
  icon: typeof LayoutGrid;
}

const NAV_ITEMS: NavItem[] = [
  {
    to: '/app',
    matchPrefixes: ['/app'],
    index: '01',
    label: 'Command Overview',
    subtitle: 'Live balances & 3-step setup guide',
    icon: LayoutGrid,
  },
  {
    to: '/app/vault',
    matchPrefixes: ['/app/vault', '/app/mandates'],
    index: '02',
    label: 'Vault & Spending Rules',
    subtitle: 'Deposit tUSD8 & create AI mandates',
    icon: Vault,
  },
  {
    to: '/app/agents',
    matchPrefixes: ['/app/agents'],
    index: '03',
    label: 'Agent ID Cards',
    subtitle: 'Register & rotate ML-DSA-65 keys',
    icon: KeyRound,
  },
  {
    to: '/app/payments',
    matchPrefixes: ['/app/payments'],
    index: '04',
    label: 'Payment Inspector',
    subtitle: 'Verify signatures & execute transfers',
    icon: Activity,
  },
  {
    to: '/app/security',
    matchPrefixes: ['/app/security', '/app/benchmarks'],
    index: '05',
    label: 'Security & Benchmarks',
    subtitle: 'Audit log & NIST FIPS 204 metrics',
    icon: ShieldCheck,
  },
  {
    to: '/app/settings',
    matchPrefixes: ['/app/settings'],
    index: '06',
    label: 'System Diagnostics',
    subtitle: 'Chain 44005 & service health',
    icon: Settings,
  },
];

function isNavItemActive(item: NavItem, pathname: string): boolean {
  if (item.to === '/app') {
    return pathname === '/app' || pathname === '/app/';
  }
  return item.matchPrefixes.some((prefix) => pathname.startsWith(prefix));
}

export function AppShell({ children }: { children: ReactNode }) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [networkNotice, setNetworkNotice] = useState<string | null>(null);
  const [guideOpenTick, setGuideOpenTick] = useState(0);
  const location = useLocation();
  const wallet = useWalletNetwork();
  const healthQuery = useVerifierHealth();
  const vaultQuery = useVaultSummary();

  const vaultSummary = vaultQuery.data?.status === 'ready' ? vaultQuery.data.data : null;
  const tokenDecimals = wallet.tokenBalance.decimals ?? vaultSummary?.tokenDecimals ?? 6;
  const tokenSymbol = wallet.tokenBalance.symbol ?? vaultSummary?.tokenSymbol ?? 'tUSD8';

  const currentNav =
    NAV_ITEMS.find((item) => isNavItemActive(item, location.pathname)) ?? NAV_ITEMS[0]!;

  const health = healthQuery.data;
  const healthStatus = health?.status ?? (healthQuery.isLoading ? 'checking' : 'unreachable');

  const handleConnect = () => {
    const primary = wallet.connectors[0];
    if (primary) {
      wallet.connect({ connector: primary });
    }
  };

  const spineContent = (
    <div className="flex flex-col justify-between min-h-full gap-4 p-4 bg-[#0B0D0E] text-[#F4F3EE] bg-pqc-grid">
      <div className="space-y-4">
        {/* Brand Header */}
        <div className="flex items-start justify-between gap-2 pb-3.5 border-b border-[#23292B]">
          <Link to="/" onClick={() => setMobileNavOpen(false)} aria-label="Back to Qrygent home">
            <QrygentMark dark />
          </Link>
          <button
            type="button"
            className="lg:hidden p-1.5 text-[#98A09E] hover:text-[#F4F3EE]"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close navigation menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Plain-Language Navigation Links with 1-Line Subtitles */}
        <nav aria-label="Primary navigation" className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isNavItemActive(item, location.pathname);
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileNavOpen(false)}
                className={`group flex items-start gap-2.5 px-2.5 py-2 transition-colors border-l-2 rounded-r-[2px] ${active
                    ? 'bg-[#0D3B2E]/55 text-[#D4F857] border-[#D4F857]'
                    : 'text-[#C8CECC] border-transparent hover:text-[#F4F3EE] hover:bg-[#121617]'
                  }`}
              >
                <Icon className="w-3.5 h-3.5 mt-0.5 shrink-0 opacity-90" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold tracking-tight leading-tight">
                      {item.label}
                    </span>
                    <span className="font-mono text-[10px] opacity-55">{item.index}</span>
                  </span>
                  <span
                    className={`block text-[10px] leading-snug mt-0.5 truncate ${active ? 'text-[#D4F857]/80' : 'text-[#7F8885]'
                      }`}
                  >
                    {item.subtitle}
                  </span>
                </span>
              </NavLink>
            );
          })}
        </nav>
      </div>

      {/* Compact Cryptographic Telemetry Spine Footer */}
      <div className="space-y-2.5 pt-3.5 border-t border-[#23292B]">
        {/* Verifier Liveness Strip */}
        <div className="px-2.5 py-2 bg-[#121617] border border-[#23292B] rounded-[2px] flex items-center justify-between gap-2 font-mono text-[10px]">
          <span className="flex items-center gap-1.5 min-w-0">
            <Cpu className="w-3 h-3 text-[#D4F857] shrink-0" aria-hidden="true" />
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${healthStatus === 'healthy'
                  ? 'bg-[#D4F857]'
                  : healthStatus === 'unconfigured'
                    ? 'bg-[#B45309]'
                    : healthStatus === 'checking'
                      ? 'bg-[#38BDF8]'
                      : 'bg-[#C92A2A]'
                }`}
            />
            <span className="uppercase text-[#F4F3EE] truncate">PQC {healthStatus}</span>
          </span>
          <span className="flex items-center gap-1.5 shrink-0">
            <span className="text-[#98A09E] tabular-nums">
              {health?.latencyMs !== undefined ? `${health.latencyMs}ms` : 'ML-DSA'}
            </span>
            <button
              type="button"
              onClick={() => healthQuery.refetch()}
              className="text-[#98A09E] hover:text-[#F4F3EE] p-0.5 cursor-pointer"
              title="Re-check PQC verifier health"
              aria-label="Re-check PQC verifier health"
            >
              <RefreshCw
                className={`w-3 h-3 ${healthQuery.isFetching ? 'animate-spin' : ''}`}
              />
            </button>
          </span>
        </div>

        {/* Wallet Connection Module */}
        <div
          data-tour="wallet-connect"
          className="p-2.5 bg-[#121617] border border-[#23292B] rounded-[2px] space-y-2"
        >
          <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[#98A09E]">
            <span className="flex items-center gap-1.5">
              <Wallet className="w-3 h-3" aria-hidden="true" />
              Owner Wallet
            </span>
            <span>
              {wallet.activeChainId !== null ? `Chain ${wallet.activeChainId}` : 'No Chain'}
            </span>
          </div>

          {wallet.isConnected && wallet.address ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs text-[#F4F3EE]">
                  {truncateHex(wallet.address)}
                </span>
                <button
                  type="button"
                  onClick={() => wallet.disconnect()}
                  className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-[#98A09E] hover:text-[#F4F3EE] cursor-pointer"
                >
                  <LogOut className="w-3 h-3" />
                  Disconnect
                </button>
              </div>
              {wallet.isSupportedChain ? (
                <div className="pt-2 border-t border-[#23292B] grid grid-cols-2 gap-2 font-mono text-[10px]">
                  <div>
                    <div className="text-[#7F8885] uppercase">Wallet {tokenSymbol}</div>
                    <div className="text-[#D4F857] font-semibold mt-0.5 tabular-nums">
                      {wallet.tokenBalance.rawBalance !== undefined
                        ? formatBaseUnits(wallet.tokenBalance.rawBalance, tokenDecimals)
                        : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#7F8885] uppercase">
                      Gas ({wallet.nativeBalance.symbol})
                    </div>
                    <div className="text-[#F4F3EE] mt-0.5 tabular-nums">
                      {wallet.nativeBalance.rawBalance !== undefined
                        ? formatBaseUnits(
                          wallet.nativeBalance.rawBalance,
                          wallet.nativeBalance.decimals,
                          4,
                        )
                        : '—'}
                    </div>
                  </div>
                </div>
              ) : null}
              {wallet.isWrongChain && wallet.targetChainId ? (
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => wallet.switchChain({ chainId: wallet.targetChainId! })}
                    disabled={wallet.isSwitching}
                    className="w-full py-1.5 px-2.5 bg-[#C92A2A] text-white font-mono text-[10px] uppercase tracking-wider cursor-pointer disabled:opacity-50"
                  >
                    {wallet.isSwitching
                      ? 'Switching Chain…'
                      : `Switch to Chain ${wallet.targetChainId}`}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await addTargetChainToWallet();
                      setNetworkNotice(res.message);
                    }}
                    className="w-full py-1.5 px-2.5 border border-[#23292B] text-[#D4F857] font-mono text-[10px] uppercase tracking-wider hover:bg-[#191F21] transition-colors cursor-pointer"
                  >
                    + Add QDay Aevum ({wallet.targetChainId})
                  </button>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={handleConnect}
                disabled={wallet.isConnecting || wallet.connectors.length === 0}
                className="w-full py-2 px-3 bg-[#D4F857] text-[#0B0D0E] font-mono text-[11px] font-semibold uppercase tracking-wider hover:bg-[#e1fc83] transition-colors cursor-pointer disabled:opacity-50"
              >
                {wallet.isConnecting ? 'Connecting…' : 'Connect EVM Wallet'}
              </button>
              {wallet.connectors
                .filter((c) => c.id === 'walletConnect')
                .map((wcConnector) => (
                  <button
                    key={wcConnector.uid}
                    type="button"
                    onClick={() => wallet.connect({ connector: wcConnector })}
                    disabled={wallet.isConnecting}
                    className="w-full py-1.5 px-3 border border-[#23292B] text-[#F4F3EE] font-mono text-[10px] uppercase tracking-wider hover:bg-[#191F21] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    WalletConnect (Reown)
                  </button>
                ))}
              {envConfig.capabilities.hasChainConfig && envConfig.chainId ? (
                <button
                  type="button"
                  onClick={async () => {
                    const res = await addTargetChainToWallet();
                    setNetworkNotice(res.message);
                  }}
                  className="w-full py-1.5 px-3 border border-[#23292B] text-[#98A09E] hover:text-[#D4F857] font-mono text-[10px] uppercase tracking-wider hover:bg-[#191F21] transition-colors cursor-pointer"
                >
                  + Add QDay Aevum ({envConfig.chainId})
                </button>
              ) : null}
            </div>
          )}
          {networkNotice ? (
            <p className="text-[10px] text-[#D4F857] leading-snug">{networkNotice}</p>
          ) : null}
          {wallet.connectError ? (
            <p className="text-[10px] text-[#FF8787] leading-snug">
              {wallet.connectError.message}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F7F6F2] text-[#0E1012]">
      {/* Desktop Permanent Obsidian Instrument Spine */}
      <aside className="hidden lg:block w-[276px] shrink-0 sticky top-0 h-screen overflow-y-auto bg-[#0B0D0E] text-[#F4F3EE] bg-pqc-grid border-r border-[#23292B]">
        {spineContent}
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileNavOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-[284px] max-w-[85vw] h-full overflow-y-auto bg-[#0B0D0E] text-[#F4F3EE] bg-pqc-grid shadow-2xl">
            {spineContent}
          </div>
          <button
            type="button"
            aria-label="Close navigation backdrop"
            className="flex-1 bg-black/55"
            onClick={() => setMobileNavOpen(false)}
          />
        </div>
      ) : null}

      {/* Main Warm Alabaster Financial Workspace */}
      <div className="flex-1 min-w-0 flex flex-col bg-atelier-grid">
        {/* Top Utility Strip */}
        <div className="sticky top-0 z-20 bg-[#F7F6F2]/92 backdrop-blur-md border-b border-[#E2DFD7] px-4 sm:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 border border-[#E2DFD7] bg-white text-[#0E1012]"
              aria-label="Open navigation menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2.5 font-mono text-[11px] uppercase tracking-[0.12em] text-[#56595C]">
              <Link
                to="/"
                className="inline-flex items-center gap-1 text-[#0D3B2E] hover:underline font-semibold"
              >
                <ArrowLeft className="w-3 h-3" />
                Qrygent
              </Link>
              <span className="opacity-35">/</span>
              <span className="text-[#0E1012] font-medium">
                {currentNav.index} · {currentNav.label}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setGuideOpenTick((n) => n + 1)}
              className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider px-2.5 py-1 border border-[#E2DFD7] bg-[#FFFFFF] text-[#0D3B2E] hover:border-[#0D3B2E] transition-colors cursor-pointer rounded-[2px]"
            >
              <BookOpen className="w-3 h-3" />
              Setup Guide
            </button>
            <TestnetAssetBadge />
            {!envConfig.capabilities.hasChainConfig ? (
              <span className="font-mono text-[10px] uppercase tracking-wider px-2.5 py-1 border border-[#B45309]/40 bg-[#B45309]/10 text-[#B45309]">
                Target Chain Unconfigured
              </span>
            ) : wallet.isWrongChain ? (
              <span className="font-mono text-[10px] uppercase tracking-wider px-2.5 py-1 border border-[#C92A2A]/40 bg-[#C92A2A]/10 text-[#C92A2A] inline-flex items-center gap-1">
                <AlertTriangle className="w-3 h-3" />
                Unsupported Chain ({wallet.activeChainId})
              </span>
            ) : (
              <span className="font-mono text-[10px] uppercase tracking-wider px-2.5 py-1 border border-[#0D3B2E]/25 bg-[#0D3B2E]/10 text-[#0D3B2E]">
                QDay Aevum · Chain {envConfig.chainId}
              </span>
            )}
          </div>
        </div>

        {/* Unsupported Chain Hard Guard Banner */}
        {wallet.isWrongChain && wallet.targetChainId ? (
          <div
            role="alert"
            className="bg-[#C92A2A] text-white px-4 sm:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                Connected wallet is on chain <strong>{wallet.activeChainId}</strong>. Deposits,
                mandates, and payment execution are blocked until you switch to verified target
                testnet chain <strong>{wallet.targetChainId}</strong>.
              </span>
            </div>
            <button
              type="button"
              onClick={() => wallet.switchChain({ chainId: wallet.targetChainId! })}
              className="px-3 py-1 bg-white text-[#C92A2A] font-mono text-[10px] font-semibold uppercase tracking-wider cursor-pointer"
            >
              Switch Network
            </button>
          </div>
        ) : null}

        {/* Page Container */}
        <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-8 py-8 space-y-8">
          {children}
        </main>
      </div>

      <GuidedSetupCompanion forceOpenTick={guideOpenTick} />
    </div>
  );
}

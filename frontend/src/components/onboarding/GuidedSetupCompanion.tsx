import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Circle,
  ExternalLink,
  Minus,
  Sparkles,
  X,
} from 'lucide-react';
import {
  useAgents,
  useMandates,
  useVaultSummary,
  useWalletNetwork,
} from '../../hooks/useQrygentData';

const DISMISSED_KEY = 'qrygent_setup_guide_dismissed_v1';

interface TutorialStep {
  id: string;
  num: string;
  title: string;
  instruction: string;
  route: string;
  ctaLabel: string;
  done: boolean;
}

export function GuidedSetupCompanion({
  forceOpenTick,
}: {
  /** Increment to reopen the guide from the top bar even if previously exited */
  forceOpenTick: number;
}) {
  const location = useLocation();
  const wallet = useWalletNetwork();
  const vaultQuery = useVaultSummary();
  const agentsQuery = useAgents();
  const mandatesQuery = useMandates();

  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(DISMISSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [minimized, setMinimized] = useState(false);
  const [manualStepIndex, setManualStepIndex] = useState<number | null>(null);

  // Reopen cleanly when user clicks "Quick Guide" in the header
  useEffect(() => {
    if (forceOpenTick > 0) {
      setDismissed(false);
      setMinimized(false);
      setManualStepIndex(null);
      try {
        window.localStorage.removeItem(DISMISSED_KEY);
      } catch {
        // Ignore restricted storage
      }
    }
  }, [forceOpenTick]);

  const hasWallet = wallet.isSupportedChain;
  const hasVaultFunds = Boolean(
    vaultQuery.data?.status === 'ready' && vaultQuery.data.data.totalBalance > 0n,
  );
  const agentCount = agentsQuery.data?.status === 'ready' ? agentsQuery.data.data.length : 0;
  const mandateCount = mandatesQuery.data?.status === 'ready' ? mandatesQuery.data.data.length : 0;

  const steps: TutorialStep[] = [
    {
      id: 'wallet',
      num: '01',
      title: 'Connect Wallet on QDay Aevum',
      instruction: wallet.isWrongChain
        ? 'Your wallet is on a different network. Switch to QDay Aevum Testnet (Chain 44005) to unlock live reads and signing.'
        : 'Connect MetaMask to QDay Aevum Testnet (Chain 44005). Need testnet tokens? Claim free tQDAY & tUSD8 from the faucet.',
      route: '/app',
      ctaLabel: wallet.isWrongChain ? 'Switch to Chain 44005' : 'Connect Wallet',
      done: hasWallet,
    },
    {
      id: 'vault',
      num: '02',
      title: 'Check or Fund Your Vault',
      instruction:
        'Open Vault Custody to review your personal wallet balance vs. deposited vault balance, and deposit tUSD8 for agent payouts.',
      route: '/app/vault',
      ctaLabel: 'Go to Vault Custody',
      done: hasVaultFunds,
    },
    {
      id: 'agent',
      num: '03',
      title: 'Create Your AI Agent ID Card',
      instruction:
        'Generate a real ML-DSA-65 post-quantum keypair in one click and register it with a free wallet signature—no terminal required.',
      route: '/app/agents',
      ctaLabel: 'Go to Agent ID Cards',
      done: agentCount > 0,
    },
    {
      id: 'mandate',
      num: '04',
      title: 'Create Your First Spending Rule',
      instruction:
        'Pick your registered agent, add an approved recipient address, set a max-per-payment cap, total budget, and expiry date.',
      route: '/app/mandates',
      ctaLabel: 'Go to Spending Rules',
      done: mandateCount > 0,
    },
  ];

  const completedCount = steps.filter((s) => s.done).length;
  const allComplete = completedCount === steps.length;
  const firstIncompleteIndex = steps.findIndex((s) => !s.done);
  const activeIndex =
    manualStepIndex !== null
      ? Math.min(manualStepIndex, steps.length - 1)
      : firstIncompleteIndex === -1
        ? steps.length - 1
        : firstIncompleteIndex;

  const activeStep = steps[activeIndex] ?? steps[0]!;
  const isOnActiveStepRoute =
    activeStep.route === '/app'
      ? location.pathname === '/app' || location.pathname === '/app/'
      : location.pathname.startsWith(activeStep.route);

  const progressPct = Math.round((completedCount / steps.length) * 100);

  const handleExit = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem(DISMISSED_KEY, '1');
    } catch {
      // Ignore restricted storage
    }
  };

  const handleWalletStepAction = () => {
    if (wallet.isWrongChain && wallet.targetChainId) {
      wallet.switchChain({ chainId: wallet.targetChainId });
      return;
    }
    const primary = wallet.connectors[0];
    if (primary) {
      wallet.connect({ connector: primary });
    }
  };

  if (dismissed) return null;

  return (
    <aside
      aria-label="Interactive setup tutorial"
      className="fixed bottom-4 right-4 z-40 max-w-[calc(100vw-2rem)]"
    >
      <AnimatePresence initial={false}>
        {minimized ? (
          <motion.button
            key="minimized-pill"
            type="button"
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ duration: 0.18 }}
            onClick={() => setMinimized(false)}
            className="flex items-center gap-2.5 px-4 py-2.5 bg-[#0B0D0E] text-[#F4F3EE] border border-[#23292B] hover:border-[#D4F857] shadow-xl rounded-[2px] cursor-pointer transition-colors"
          >
            <BookOpen className="w-4 h-4 text-[#D4F857]" />
            <span className="font-mono text-[11px] uppercase tracking-wider font-semibold">
              Setup Guide
            </span>
            <span className="font-mono text-[10px] px-1.5 py-0.5 bg-[#0D3B2E] text-[#D4F857] rounded-[2px] tabular-nums">
              {completedCount}/{steps.length}
            </span>
          </motion.button>
        ) : (
          <motion.div
            key="expanded-guide"
            initial={{ opacity: 0, y: 18, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.22 }}
            className="w-[344px] max-w-full bg-[#FFFFFF] border border-[#0E1012]/20 shadow-[0_24px_60px_-20px_rgba(11,13,14,0.4)] rounded-[2px] overflow-hidden"
          >
            {/* Obsidian Header + Live Progress Bar */}
            <div className="bg-[#0B0D0E] text-[#F4F3EE] px-4 py-3 space-y-2.5 border-b border-[#23292B]">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[#D4F857] font-semibold">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {allComplete
                      ? 'Setup Complete · Ready to Pay'
                      : `Guided Setup · ${completedCount}/${steps.length} Done`}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setMinimized(true)}
                    aria-label="Minimize setup guide"
                    title="Minimize"
                    className="p-1 text-[#98A09E] hover:text-[#F4F3EE] cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleExit}
                    aria-label="Exit setup guide"
                    title="Exit tutorial"
                    className="p-1 text-[#98A09E] hover:text-[#F4F3EE] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="h-1 w-full bg-[#23292B] overflow-hidden rounded-full">
                <div
                  className="h-full bg-[#D4F857] transition-all duration-300"
                  style={{ width: `${Math.max(8, progressPct)}%` }}
                />
              </div>
            </div>

            {/* Interactive Step List */}
            <div className="px-4 py-3 border-b border-[#E2DFD7] bg-[#F7F6F2] space-y-1">
              {steps.map((step, idx) => {
                const isSelected = idx === activeIndex;
                return (
                  <button
                    key={step.id}
                    type="button"
                    onClick={() => setManualStepIndex(idx)}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-left rounded-[2px] transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#FFFFFF] border border-[#0D3B2E]/35 text-[#0E1012]'
                        : 'border border-transparent text-[#56595C] hover:text-[#0E1012]'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      {step.done ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#0D3B2E] shrink-0" />
                      ) : (
                        <Circle
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isSelected ? 'text-[#0D3B2E]' : 'text-[#98A09E]'
                          }`}
                        />
                      )}
                      <span
                        className={`text-xs truncate ${
                          step.done
                            ? 'line-through text-[#56595C]'
                            : isSelected
                              ? 'font-semibold text-[#0E1012]'
                              : ''
                        }`}
                      >
                        {step.num}. {step.title}
                      </span>
                    </span>
                    {isSelected && !step.done ? (
                      <span className="font-mono text-[9px] uppercase tracking-wider text-[#0D3B2E] font-semibold shrink-0">
                        Next
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>

            {/* Active Step Coaching Body */}
            <div className="p-4 space-y-3.5">
              {allComplete ? (
                <>
                  <div className="space-y-1">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-[#0D3B2E] font-semibold">
                      First Spending Rule Active
                    </div>
                    <p className="text-xs text-[#56595C] leading-relaxed">
                      Your wallet, vault, ML-DSA-65 agent ID, and spending rule are all live. Open{' '}
                      <strong className="text-[#0E1012]">Payment Inspector</strong> to sign and
                      verify your first post-quantum payment.
                    </p>
                  </div>
                  <Link
                    to="/app/payments"
                    className="w-full py-2.5 px-3 bg-[#0D3B2E] text-[#D4F857] hover:bg-[#0A2E24] font-mono text-[11px] font-semibold uppercase tracking-wider inline-flex items-center justify-center gap-1.5 rounded-[2px]"
                  >
                    Open Payment Inspector
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </>
              ) : (
                <>
                  <div className="space-y-1">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-[#0D3B2E] font-semibold">
                      Step {activeStep.num} · {activeStep.done ? 'Completed' : 'Action Guide'}
                    </div>
                    <h3 className="font-display text-base font-semibold text-[#0E1012]">
                      {activeStep.title}
                    </h3>
                    <p className="text-xs text-[#56595C] leading-relaxed">
                      {activeStep.instruction}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {activeStep.id === 'wallet' && !hasWallet ? (
                      <>
                        <button
                          type="button"
                          onClick={handleWalletStepAction}
                          disabled={wallet.isConnecting || wallet.isSwitching}
                          className="flex-1 py-2 px-3 bg-[#0D3B2E] text-[#D4F857] hover:bg-[#0A2E24] font-mono text-[11px] font-semibold uppercase tracking-wider inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 rounded-[2px]"
                        >
                          {wallet.isConnecting
                            ? 'Connecting…'
                            : wallet.isSwitching
                              ? 'Switching…'
                              : activeStep.ctaLabel}
                        </button>
                        <a
                          href="https://faucet.qday.info/en"
                          target="_blank"
                          rel="noreferrer"
                          className="py-2 px-2.5 border border-[#E2DFD7] text-[#0E1012] hover:border-[#0E1012] font-mono text-[10px] uppercase tracking-wider inline-flex items-center gap-1 rounded-[2px]"
                        >
                          Faucet
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </>
                    ) : isOnActiveStepRoute ? (
                      <div className="w-full p-2.5 bg-[#0D3B2E]/[0.07] border border-[#0D3B2E]/25 font-mono text-[10px] text-[#0D3B2E] text-center">
                        You&apos;re on the right page — complete this step above ↑
                      </div>
                    ) : (
                      <Link
                        to={activeStep.route}
                        onClick={() => setManualStepIndex(null)}
                        className="w-full py-2.5 px-3 bg-[#0D3B2E] text-[#D4F857] hover:bg-[#0A2E24] font-mono text-[11px] font-semibold uppercase tracking-wider inline-flex items-center justify-center gap-1.5 rounded-[2px]"
                      >
                        {activeStep.ctaLabel}
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    )}
                  </div>
                </>
              )}

              <div className="pt-2 border-t border-[#E2DFD7] flex items-center justify-between font-mono text-[10px] text-[#56595C]">
                <span>Auto-updates as you progress</span>
                <button
                  type="button"
                  onClick={handleExit}
                  className="hover:text-[#0E1012] underline cursor-pointer"
                >
                  Exit guide
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </aside>
  );
}

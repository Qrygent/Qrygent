import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Minus,
  MousePointerClick,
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
const STEP_INDEX_KEY = 'qrygent_setup_guide_step_v1';

interface SpotlightStep {
  id: string;
  pageLabel: string;
  route: string;
  targetSelector: string;
  actionTag: string;
  title: string;
  instruction: string;
  hint?: string;
  showFaucet?: boolean;
  isComplete?: (ctx: {
    hasWallet: boolean;
    hasVaultFunds: boolean;
    agentCount: number;
    mandateCount: number;
  }) => boolean;
}

const SPOTLIGHT_STEPS: SpotlightStep[] = [
  {
    id: 'wallet',
    pageLabel: 'Command Overview',
    route: '/app',
    targetSelector: '[data-tour="wallet-connect"]',
    actionTag: 'CLICK TO CONNECT',
    title: 'Connect MetaMask on QDay Aevum',
    instruction:
      'Click "Connect EVM Wallet" in the highlighted sidebar card to link MetaMask on QDay Aevum Testnet (Chain 44005).',
    hint: 'Need free test tokens first? Use the QDay Faucet link below to claim tQDAY and tUSD8.',
    showFaucet: true,
    isComplete: (ctx) => ctx.hasWallet,
  },
  {
    id: 'vault-deposit',
    pageLabel: 'Vault Custody',
    route: '/app/vault',
    targetSelector: '[data-tour="vault-amount"]',
    actionTag: 'ENTER AMOUNT',
    title: 'Enter Deposit Amount (tUSD8)',
    instruction:
      'Type how many tUSD8 tokens you want to deposit into the vault safe (for example: 1), then click "Approve & Deposit Test Tokens" below.',
    hint: 'Vault balance is already funded if it shows > 0 tUSD8. Non-owner wallets can skip straight to Step 3.',
    isComplete: (ctx) => ctx.hasVaultFunds,
  },
  {
    id: 'agent-name',
    pageLabel: 'Agent ID Cards',
    route: '/app/agents',
    targetSelector: '[data-tour="agent-quick-name"]',
    actionTag: 'ENTER BOT NAME',
    title: 'Name Your Autonomous AI Agent',
    instruction:
      'Keep "Treasury Settlement Agent" or type your own display name for the AI bot in this highlighted box.',
    hint: 'This label helps you recognize which AI agent holds each post-quantum key.',
    isComplete: (ctx) => ctx.agentCount > 0,
  },
  {
    id: 'agent-register',
    pageLabel: 'Agent ID Cards',
    route: '/app/agents',
    targetSelector: '[data-tour="agent-quick-submit"]',
    actionTag: 'CLICK TO REGISTER',
    title: 'Generate & Register ML-DSA-65 Key',
    instruction:
      'Click this highlighted button to generate a real NIST FIPS 204 ML-DSA-65 keypair and approve the 1 free MetaMask signature.',
    hint: 'Zero gas is spent for key registration—it is an off-chain ownership proof.',
    isComplete: (ctx) => ctx.agentCount > 0,
  },
  {
    id: 'mandate-agent',
    pageLabel: 'AI Spending Rules',
    route: '/app/mandates',
    targetSelector: '[data-tour="mandate-agent"]',
    actionTag: 'SELECT AGENT',
    title: 'Choose Which AI Agent Gets This Rule',
    instruction:
      'Select your newly registered AI agent from the dropdown (or paste its 0x… Agent ID) so this spending rule binds strictly to that agent.',
    isComplete: (ctx) => ctx.mandateCount > 0,
  },
  {
    id: 'mandate-recipient',
    pageLabel: 'AI Spending Rules',
    route: '/app/mandates',
    targetSelector: '[data-tour="mandate-recipient"]',
    actionTag: 'PASTE & CLICK ADD',
    title: 'Add an Approved Recipient Address',
    instruction:
      'Paste a destination wallet address (0x…) that your agent is allowed to pay, then click "+ Add".',
    hint: 'Any payment to an address outside this allowlist automatically reverts on-chain.',
    isComplete: (ctx) => ctx.mandateCount > 0,
  },
  {
    id: 'mandate-limits',
    pageLabel: 'AI Spending Rules',
    route: '/app/mandates',
    targetSelector: '[data-tour="mandate-limits"]',
    actionTag: 'ENTER LIMITS & EXPIRY',
    title: 'Set Spending Caps & Expiration',
    instruction:
      'Enter a Max / Payment (e.g. 0.25), an Aggregate Budget (e.g. 1), and pick a future Expiry Date & Time.',
    hint: 'Max / Payment must be less than or equal to your Aggregate Budget.',
    isComplete: (ctx) => ctx.mandateCount > 0,
  },
  {
    id: 'mandate-submit',
    pageLabel: 'AI Spending Rules',
    route: '/app/mandates',
    targetSelector: '[data-tour="mandate-submit"]',
    actionTag: 'CLICK TO CREATE RULE',
    title: 'Lock Your First Spending Rule On-Chain',
    instruction:
      'Click this highlighted button and confirm in MetaMask to write your first AI spending rule into QrygentVault.',
    hint: 'If your wallet is read-only (not contract owner), you can still click Next to test real ML-DSA-65 signing.',
    isComplete: (ctx) => ctx.mandateCount > 0,
  },
  {
    id: 'payments-test',
    pageLabel: 'Payment Inspector',
    route: '/app/payments',
    targetSelector: '[data-tour="payments-simulator"]',
    actionTag: 'SIGN & VERIFY LIVE',
    title: 'Test a Real Post-Quantum Payment',
    instruction:
      'You’re ready! Click "Sign & Verify Valid Payment" to run a real 3,309-byte ML-DSA-65 signature—or click "Test Tampered Amount" to watch Qrygent block tampering live.',
    hint: 'You can reopen this step-by-step guide anytime from "Setup Guide" in the top bar.',
  },
];

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

function computePopoverStyle(rect: TargetRect | null): {
  top?: number;
  left?: number;
  bottom?: number;
  right?: number;
} {
  if (!rect || typeof window === 'undefined' || window.innerWidth < 768) {
    return { bottom: 16, right: 16 };
  }

  const cardW = 348;
  const cardH = 310;
  const gap = 16;
  const margin = 16;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  // Prefer placing to the right of the highlighted target
  if (rect.left + rect.width + gap + cardW + margin <= vw) {
    return {
      left: rect.left + rect.width + gap,
      top: Math.max(margin, Math.min(vh - cardH - margin, rect.top)),
    };
  }

  // Otherwise place to the left of the highlighted target
  if (rect.left - gap - cardW >= margin) {
    return {
      left: rect.left - gap - cardW,
      top: Math.max(margin, Math.min(vh - cardH - margin, rect.top)),
    };
  }

  // Otherwise place below the highlighted target
  if (rect.top + rect.height + gap + cardH + margin <= vh) {
    return {
      left: Math.max(margin, Math.min(vw - cardW - margin, rect.left)),
      top: rect.top + rect.height + gap,
    };
  }

  // Fallback: place above or dock bottom-right
  if (rect.top - gap - cardH >= margin) {
    return {
      left: Math.max(margin, Math.min(vw - cardW - margin, rect.left)),
      top: rect.top - gap - cardH,
    };
  }

  return { bottom: 16, right: 16 };
}

export function GuidedSetupCompanion({
  forceOpenTick,
}: {
  /** Increment to reopen the step-by-step spotlight tutorial from the top bar */
  forceOpenTick: number;
}) {
  const location = useLocation();
  const navigate = useNavigate();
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
  const [stepIndex, setStepIndex] = useState<number>(() => {
    try {
      const saved = Number.parseInt(window.localStorage.getItem(STEP_INDEX_KEY) ?? '0', 10);
      if (Number.isInteger(saved) && saved >= 0 && saved < SPOTLIGHT_STEPS.length) {
        return saved;
      }
    } catch {
      // Ignore storage errors
    }
    return 0;
  });
  const [targetRect, setTargetRect] = useState<TargetRect | null>(null);

  // Reopen cleanly when user clicks "Setup Guide" in the header
  useEffect(() => {
    if (forceOpenTick > 0) {
      setDismissed(false);
      setMinimized(false);
      try {
        window.localStorage.removeItem(DISMISSED_KEY);
      } catch {
        // Ignore restricted storage
      }
    }
  }, [forceOpenTick]);

  // Persist current step index
  useEffect(() => {
    try {
      window.localStorage.setItem(STEP_INDEX_KEY, String(stepIndex));
    } catch {
      // Ignore restricted storage
    }
  }, [stepIndex]);

  const activeStep = SPOTLIGHT_STEPS[stepIndex] ?? SPOTLIGHT_STEPS[0]!;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === SPOTLIGHT_STEPS.length - 1;

  const progressCtx = {
    hasWallet: wallet.isSupportedChain,
    hasVaultFunds: Boolean(
      vaultQuery.data?.status === 'ready' && vaultQuery.data.data.totalBalance > 0n,
    ),
    agentCount: agentsQuery.data?.status === 'ready' ? agentsQuery.data.data.length : 0,
    mandateCount: mandatesQuery.data?.status === 'ready' ? mandatesQuery.data.data.length : 0,
  };
  const stepDone = activeStep.isComplete ? activeStep.isComplete(progressCtx) : false;

  const isOnStepRoute =
    activeStep.route === '/app'
      ? location.pathname === '/app' || location.pathname === '/app/'
      : location.pathname.startsWith(activeStep.route);

  // Measure target element & keep spotlight locked on scroll/resize
  const measureTarget = useCallback(
    (shouldScroll: boolean) => {
      if (dismissed || minimized || !isOnStepRoute) {
        setTargetRect(null);
        return;
      }
      const el = document.querySelector(activeStep.targetSelector) as HTMLElement | null;
      if (!el) {
        setTargetRect(null);
        return;
      }

      if (shouldScroll) {
        try {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } catch {
          // Non-browser test environment (jsdom)
        }
      }

      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        setTargetRect(null);
        return;
      }

      setTargetRect({
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
      });
    },
    [activeStep.targetSelector, dismissed, isOnStepRoute, minimized],
  );

  useEffect(() => {
    if (dismissed || minimized || !isOnStepRoute) {
      setTargetRect(null);
      return;
    }

    // Initial measure after route/tab renders
    const timer = window.setTimeout(() => measureTarget(true), 120);
    const secondMeasure = window.setTimeout(() => measureTarget(false), 450);

    const onViewportChange = () => measureTarget(false);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);

    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(secondMeasure);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  }, [dismissed, isOnStepRoute, location.pathname, measureTarget, minimized, stepIndex]);

  const goToStep = (nextIndex: number) => {
    const clamped = Math.max(0, Math.min(SPOTLIGHT_STEPS.length - 1, nextIndex));
    const targetStep = SPOTLIGHT_STEPS[clamped]!;
    setStepIndex(clamped);

    const onTargetRoute =
      targetStep.route === '/app'
        ? location.pathname === '/app' || location.pathname === '/app/'
        : location.pathname.startsWith(targetStep.route);

    if (!onTargetRoute) {
      navigate(targetStep.route);
    }
  };

  const handleExit = () => {
    setDismissed(true);
    setTargetRect(null);
    try {
      window.localStorage.setItem(DISMISSED_KEY, '1');
    } catch {
      // Ignore restricted storage
    }
  };

  if (dismissed) return null;

  const progressPct = Math.round(((stepIndex + 1) / SPOTLIGHT_STEPS.length) * 100);
  const popoverPosition = computePopoverStyle(targetRect);

  return (
    <>
      {/* Non-Blocking Spotlight Ring Highlighting the Exact Target Input/Button */}
      {!minimized && targetRect ? (
        <div
          aria-hidden="true"
          className="fixed z-40 pointer-events-none rounded-[4px] border-2 border-[#D4F857] shadow-[0_0_0_4px_rgba(13,59,46,0.35),0_0_24px_rgba(212,248,87,0.45)] transition-all duration-200"
          style={{
            top: targetRect.top - 6,
            left: targetRect.left - 6,
            width: targetRect.width + 12,
            height: targetRect.height + 12,
          }}
        >
          <span className="absolute -top-6 left-0 px-2 py-0.5 bg-[#0D3B2E] text-[#D4F857] font-mono text-[9px] font-semibold uppercase tracking-widest rounded-[2px] whitespace-nowrap shadow">
            Step {stepIndex + 1} · {activeStep.actionTag}
          </span>
        </div>
      ) : null}

      {/* Floating Coaching Popover or Minimized Pill */}
      <aside
        aria-label="Interactive setup tutorial"
        className="fixed z-50 max-w-[calc(100vw-2rem)] transition-all duration-200"
        style={minimized ? { bottom: 16, right: 16 } : popoverPosition}
      >
        <AnimatePresence initial={false}>
          {minimized ? (
            <motion.button
              key="minimized-pill"
              type="button"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: 0.16 }}
              onClick={() => setMinimized(false)}
              className="flex items-center gap-2.5 px-4 py-2.5 bg-[#0B0D0E] text-[#F4F3EE] border border-[#23292B] hover:border-[#D4F857] shadow-xl rounded-[2px] cursor-pointer transition-colors"
            >
              <BookOpen className="w-4 h-4 text-[#D4F857]" />
              <span className="font-mono text-[11px] uppercase tracking-wider font-semibold">
                Setup Guide
              </span>
              <span className="font-mono text-[10px] px-1.5 py-0.5 bg-[#0D3B2E] text-[#D4F857] rounded-[2px] tabular-nums">
                {stepIndex + 1}/{SPOTLIGHT_STEPS.length}
              </span>
            </motion.button>
          ) : (
            <motion.div
              key="expanded-step-card"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: 0.18 }}
              className="w-[348px] max-w-full bg-[#FFFFFF] border border-[#0E1012]/25 shadow-[0_24px_60px_-16px_rgba(11,13,14,0.45)] rounded-[2px] overflow-hidden"
            >
              {/* Obsidian Header */}
              <div className="bg-[#0B0D0E] text-[#F4F3EE] px-4 py-3 space-y-2 border-b border-[#23292B]">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[#D4F857] font-semibold">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Step {stepIndex + 1} of {SPOTLIGHT_STEPS.length} · {activeStep.pageLabel}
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
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              {/* Step Instruction Body */}
              <div className="p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-[#0D3B2E]/10 border border-[#0D3B2E]/25 font-mono text-[9px] uppercase tracking-widest text-[#0D3B2E] font-semibold">
                    <MousePointerClick className="w-3 h-3" />
                    {activeStep.actionTag}
                  </span>
                  {stepDone ? (
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#0D3B2E] font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Completed
                    </span>
                  ) : null}
                </div>

                <div className="space-y-1">
                  <h3 className="font-display text-lg font-semibold text-[#0E1012] leading-snug">
                    {activeStep.title}
                  </h3>
                  <p className="text-xs text-[#0E1012] leading-relaxed">{activeStep.instruction}</p>
                </div>

                {activeStep.hint ? (
                  <p className="text-[11px] text-[#56595C] bg-[#F7F6F2] border border-[#E2DFD7] p-2.5 leading-relaxed">
                    {activeStep.hint}
                  </p>
                ) : null}

                {activeStep.showFaucet ? (
                  <a
                    href="https://faucet.qday.info/en"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-[#0D3B2E] font-semibold hover:underline"
                  >
                    Open QDay Aevum Faucet (tQDAY &amp; tUSD8)
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ) : null}

                {!isOnStepRoute ? (
                  <button
                    type="button"
                    onClick={() => navigate(activeStep.route)}
                    className="w-full py-2 px-3 bg-[#EFECE4] border border-[#0D3B2E]/30 text-[#0D3B2E] hover:bg-[#E2DFD7] font-mono text-[10px] font-semibold uppercase tracking-wider cursor-pointer rounded-[2px]"
                  >
                    Take Me to {activeStep.pageLabel} →
                  </button>
                ) : null}
              </div>

              {/* Navigation Footer */}
              <div className="px-4 py-3 bg-[#F7F6F2] border-t border-[#E2DFD7] flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isFirst}
                    onClick={() => goToStep(stepIndex - 1)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#E2DFD7] bg-white text-[#0E1012] hover:border-[#0E1012] font-mono text-[10px] uppercase tracking-wider disabled:opacity-40 cursor-pointer rounded-[2px]"
                  >
                    <ArrowLeft className="w-3 h-3" />
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={handleExit}
                    className="px-2 py-1.5 font-mono text-[10px] text-[#56595C] hover:text-[#0E1012] underline cursor-pointer"
                  >
                    Exit
                  </button>
                </div>

                {isLast ? (
                  <button
                    type="button"
                    onClick={handleExit}
                    className="px-3.5 py-1.5 bg-[#0D3B2E] text-[#D4F857] hover:bg-[#0A2E24] font-mono text-[10px] font-semibold uppercase tracking-wider cursor-pointer rounded-[2px]"
                  >
                    Finish Tour ✓
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => goToStep(stepIndex + 1)}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 bg-[#0D3B2E] text-[#D4F857] hover:bg-[#0A2E24] font-mono text-[10px] font-semibold uppercase tracking-wider cursor-pointer rounded-[2px]"
                  >
                    Next Step
                    <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </aside>
    </>
  );
}

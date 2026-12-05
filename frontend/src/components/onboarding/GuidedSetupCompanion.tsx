import { useCallback, useEffect, useRef, useState } from 'react';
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
  PartyPopper,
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

interface LiveProgressSnapshot {
  hasWallet: boolean;
  walletShort: string;
  hasVaultFunds: boolean;
  vaultBalanceLabel: string;
  agentCount: number;
  mandateCount: number;
  domSignals: {
    vaultAmountTyped: boolean;
    agentNameReady: boolean;
    mandateAgentFilled: boolean;
    mandateRecipientAdded: boolean;
    mandateLimitsFilled: boolean;
    mandateValidatedOrCreated: boolean;
    paymentTested: boolean;
  };
}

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
  /** Real completion detector — checks live chain/wallet/verifier state & real user DOM input */
  isCompleted: (ctx: LiveProgressSnapshot) => boolean;
  /** Congratulatory headline shown once the user completes this step */
  congratsTitle: string;
  /** Plain-English recap of what the user just accomplished */
  whatYouDid: (ctx: LiveProgressSnapshot) => string;
  /** Clear preview of what comes next BEFORE moving them forward */
  whatComesNext: string;
}

const BYTES32_RE = /^0x[0-9a-fA-F]{64}$/;

const SPOTLIGHT_STEPS: SpotlightStep[] = [
  {
    id: 'wallet',
    pageLabel: 'Command Overview',
    route: '/app',
    targetSelector: '[data-tour="wallet-connect"]',
    actionTag: 'CLICK TO CONNECT',
    title: 'Connect MetaMask on QDay Aevum',
    instruction:
      'Click "Connect EVM Wallet" in the highlighted sidebar card to link MetaMask to QDay Aevum Testnet (Chain 44005).',
    hint: 'Need free test tokens? Use the QDay Faucet link below to claim tQDAY and tUSD8.',
    showFaucet: true,
    isCompleted: (ctx) => ctx.hasWallet,
    congratsTitle: 'Wallet connected on QDay Aevum!',
    whatYouDid: (ctx) =>
      `You linked ${ctx.walletShort || 'your MetaMask wallet'} to QDay Aevum Testnet (Chain 44005) so Qrygent can read your live tUSD8 and tQDAY balances.`,
    whatComesNext:
      'Next, we’ll visit Vault Custody so you can inspect your personal wallet balance vs. the smart contract vault balance and deposit tUSD8.',
  },
  {
    id: 'vault-deposit',
    pageLabel: 'Vault Custody',
    route: '/app/vault',
    targetSelector: '[data-tour="vault-amount"]',
    actionTag: 'ENTER AMOUNT',
    title: 'Check or Fund Your Vault (tUSD8)',
    instruction:
      'Enter an amount of tUSD8 to deposit into QrygentVault (for example: 1), then click "Approve & Deposit Test Tokens".',
    hint: 'If your wallet is not the vault contract owner, you can inspect balances and click "Skip this step" below.',
    isCompleted: (ctx) => ctx.hasVaultFunds || ctx.domSignals.vaultAmountTyped,
    congratsTitle: 'Vault liquidity verified!',
    whatYouDid: (ctx) =>
      ctx.hasVaultFunds
        ? `You confirmed QrygentVault holds ${ctx.vaultBalanceLabel} ready for authorized agent payouts—separate from your personal wallet.`
        : 'You prepared a base-unit accurate tUSD8 deposit amount for QrygentVault.',
    whatComesNext:
      'Next, we’ll head to Agent ID Cards where you’ll name your autonomous AI agent and issue its post-quantum identity.',
  },
  {
    id: 'agent-name',
    pageLabel: 'Agent ID Cards',
    route: '/app/agents',
    targetSelector: '[data-tour="agent-quick-name"]',
    actionTag: 'NAME YOUR AGENT',
    title: 'Name Your Autonomous AI Agent',
    instruction:
      'Review or edit the AI Bot Display Name in the highlighted box (e.g. "Treasury Settlement Agent" or "Cloud API Bot").',
    hint: 'Type at least 2 characters so you can identify this agent across spending rules and audit logs.',
    isCompleted: (ctx) => ctx.agentCount > 0 || ctx.domSignals.agentNameReady,
    congratsTitle: 'Agent identity named!',
    whatYouDid: () =>
      'You gave your autonomous AI agent a clear display name so every future signature and spending rule is easy to audit.',
    whatComesNext:
      'Next, right beside this field, you’ll click to generate a real NIST FIPS 204 ML-DSA-65 keypair and register its public key with MetaMask.',
  },
  {
    id: 'agent-register',
    pageLabel: 'Agent ID Cards',
    route: '/app/agents',
    targetSelector: '[data-tour="agent-quick-submit"]',
    actionTag: 'CLICK TO REGISTER',
    title: 'Generate & Register ML-DSA-65 Key',
    instruction:
      'Click the highlighted "1-Click Create & Register AI Agent" button and approve the single free MetaMask signature.',
    hint: 'This generates a real 1,952-byte ML-DSA-65 public key and proves ownership off-chain with zero gas cost.',
    isCompleted: (ctx) => ctx.agentCount > 0,
    congratsTitle: 'Quantum-safe Agent ID registered!',
    whatYouDid: (ctx) =>
      `You generated a real NIST FIPS 204 ML-DSA-65 keypair and registered it live (${ctx.agentCount} active agent${ctx.agentCount === 1 ? '' : 's'} in registry).`,
    whatComesNext:
      'Next, we’ll open AI Spending Rules so you can attach strict financial guardrails (allowlist, caps, budget, expiry) to this agent.',
  },
  {
    id: 'mandate-agent',
    pageLabel: 'AI Spending Rules',
    route: '/app/mandates',
    targetSelector: '[data-tour="mandate-agent"]',
    actionTag: 'SELECT AGENT',
    title: 'Bind Your AI Agent to a Spending Rule',
    instruction:
      'Choose your registered AI agent from the highlighted dropdown (or paste its 66-character 0x… Agent ID).',
    isCompleted: (ctx) => ctx.mandateCount > 0 || ctx.domSignals.mandateAgentFilled,
    congratsTitle: 'Agent bound to your rule!',
    whatYouDid: () =>
      'You linked this spending rule specifically to your agent’s unique bytes32 Agent ID—no other bot can spend under it.',
    whatComesNext:
      'Next, you’ll lock down the Approved Recipients Allowlist so this agent can only pay wallets you explicitly trust.',
  },
  {
    id: 'mandate-recipient',
    pageLabel: 'AI Spending Rules',
    route: '/app/mandates',
    targetSelector: '[data-tour="mandate-recipient"]',
    actionTag: 'PASTE & CLICK ADD',
    title: 'Add an Approved Recipient Address',
    instruction:
      'Paste a destination wallet address (0x…) that this AI agent is allowed to pay, then click "+ Add".',
    hint: 'Any payment targeting an address outside this list automatically reverts on-chain with RecipientNotAllowed().',
    isCompleted: (ctx) => ctx.mandateCount > 0 || ctx.domSignals.mandateRecipientAdded,
    congratsTitle: 'Recipient allowlist locked in!',
    whatYouDid: () =>
      'You added an approved recipient address to this spending rule, defending your vault against prompt-injected destination swaps.',
    whatComesNext:
      'Next, you’ll enter the single-payment cap, total aggregate budget, and expiration date.',
  },
  {
    id: 'mandate-limits',
    pageLabel: 'AI Spending Rules',
    route: '/app/mandates',
    targetSelector: '[data-tour="mandate-limits"]',
    actionTag: 'ENTER CAPS & EXPIRY',
    title: 'Set Spending Caps & Expiration',
    instruction:
      'Fill in Max / Payment (e.g. 0.25), Aggregate Budget (e.g. 1), and choose a future Expiry Date & Time.',
    hint: 'Max / Payment cannot exceed Aggregate Budget. Amounts are automatically encoded to exact uint256 base units.',
    isCompleted: (ctx) => ctx.mandateCount > 0 || ctx.domSignals.mandateLimitsFilled,
    congratsTitle: 'Spending guardrails configured!',
    whatYouDid: () =>
      'You defined hard per-transaction and total budget ceilings plus an automatic expiration cutoff for this AI agent.',
    whatComesNext:
      'Next, you’ll click the submit button below to write (or validate) your first AI spending rule.',
  },
  {
    id: 'mandate-submit',
    pageLabel: 'AI Spending Rules',
    route: '/app/mandates',
    targetSelector: '[data-tour="mandate-submit"]',
    actionTag: 'CLICK TO CREATE RULE',
    title: 'Create Your First AI Spending Rule',
    instruction:
      'Click the highlighted button to submit your spending rule on-chain (or validate the encoded uint256 policy locally).',
    hint: 'If your wallet is read-only on this vault, you can click "Skip this step" to test real ML-DSA-65 signing next.',
    isCompleted: (ctx) => ctx.mandateCount > 0 || ctx.domSignals.mandateValidatedOrCreated,
    congratsTitle: 'First AI spending rule ready!',
    whatYouDid: (ctx) =>
      ctx.mandateCount > 0
        ? `You created an active on-chain mandate (${ctx.mandateCount} on QrygentVault) enforced independently by Solidity.`
        : 'You validated your spending rule policy into exact uint256 base units ready for on-chain enforcement.',
    whatComesNext:
      'Finally, we’ll open Payment Inspector so you can watch a real 3,309-byte ML-DSA-65 signature get verified—and see tampering get blocked live.',
  },
  {
    id: 'payments-test',
    pageLabel: 'Payment Inspector',
    route: '/app/payments',
    targetSelector: '[data-tour="payments-simulator"]',
    actionTag: 'SIGN & VERIFY LIVE',
    title: 'Verify a Real Post-Quantum Payment',
    instruction:
      'Launch any scenario in the Prompt-Injection Arena (or switch to Interactive Signer) to run a real 3,309-byte ML-DSA-65 verification—and watch Qrygent defeat attacks live.',
    hint: 'Every verdict updates strictly from real responses returned by the verification service.',
    isCompleted: (ctx) => ctx.domSignals.paymentTested,
    congratsTitle: 'Guided walkthrough complete!',
    whatYouDid: () =>
      'You ran a real NIST FIPS 204 ML-DSA-65 payment verification end-to-end and inspected the live security verdict.',
    whatComesNext:
      'You’re ready to use Qrygent freely! Explore Security & Benchmarks anytime, or reopen this guide from "Setup Guide" in the top bar.',
  },
];

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

function readDomSignals(): LiveProgressSnapshot['domSignals'] {
  if (typeof document === 'undefined') {
    return {
      vaultAmountTyped: false,
      agentNameReady: false,
      mandateAgentFilled: false,
      mandateRecipientAdded: false,
      mandateLimitsFilled: false,
      mandateValidatedOrCreated: false,
      paymentTested: false,
    };
  }

  const vaultInput = document.getElementById('vault-amount') as HTMLInputElement | null;
  const agentNameInput = document.getElementById('quick-agent-name') as HTMLInputElement | null;
  const mandateAgentInput = document.getElementById('mandate-agent-id') as HTMLInputElement | null;
  const mandateMaxInput = document.getElementById('mandate-max-tx') as HTMLInputElement | null;
  const mandateBudgetInput = document.getElementById('mandate-budget') as HTMLInputElement | null;
  const mandateExpiryInput = document.getElementById('mandate-expiry') as HTMLInputElement | null;
  const recipientItems = document.querySelectorAll('[data-tour="mandate-recipient"] ul li');

  const bodyText = document.body?.textContent ?? '';
  const mandateValidatedOrCreated =
    bodyText.includes('Policy Validated Locally') || bodyText.includes('created on-chain.');
  const paymentTested =
    bodyText.includes('APPROVED BY QUANTUM VERIFIER') ||
    bodyText.includes('BLOCKED FAIL-CLOSED:') ||
    bodyText.includes('Settled On-Chain:');

  return {
    vaultAmountTyped: Boolean(vaultInput && Number.parseFloat(vaultInput.value) > 0),
    agentNameReady: Boolean(
      agentNameInput &&
        agentNameInput.value.trim().length >= 2 &&
        document.activeElement !== null &&
        agentNameInput.dataset.touched === '1',
    ),
    mandateAgentFilled: Boolean(
      mandateAgentInput && BYTES32_RE.test(mandateAgentInput.value.trim()),
    ),
    mandateRecipientAdded: recipientItems.length > 0,
    mandateLimitsFilled: Boolean(
      mandateMaxInput &&
        Number.parseFloat(mandateMaxInput.value) > 0 &&
        mandateBudgetInput &&
        Number.parseFloat(mandateBudgetInput.value) > 0 &&
        mandateExpiryInput &&
        mandateExpiryInput.value.trim().length > 0,
    ),
    mandateValidatedOrCreated,
    paymentTested,
  };
}

function computePopoverStyle(
  rect: TargetRect | null,
  measuredCardSize: { width: number; height: number },
): {
  top?: number;
  left?: number;
  bottom?: number;
  right?: number;
} {
  if (!rect || typeof window === 'undefined' || window.innerWidth < 768) {
    return { bottom: 16, right: 16 };
  }

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const margin = 16;
  const gap = 16;
  const cardW = Math.min(measuredCardSize.width || 368, vw - margin * 2);
  const cardH = Math.min(measuredCardSize.height || 420, vh - margin * 2);

  const clampTop = (desiredTop: number) =>
    Math.max(margin, Math.min(vh - cardH - margin, desiredTop));
  const clampLeft = (desiredLeft: number) =>
    Math.max(margin, Math.min(vw - cardW - margin, desiredLeft));

  // Prefer placing to the right of the highlighted target (aligned nicely and clamped inside viewport)
  if (rect.left + rect.width + gap + cardW + margin <= vw) {
    return {
      left: clampLeft(rect.left + rect.width + gap),
      top: clampTop(rect.top),
    };
  }

  // Otherwise place to the left of the highlighted target
  if (rect.left - gap - cardW >= margin) {
    return {
      left: clampLeft(rect.left - gap - cardW),
      top: clampTop(rect.top),
    };
  }

  // Otherwise place below the highlighted target if it fits fully
  if (rect.top + rect.height + gap + cardH + margin <= vh) {
    return {
      left: clampLeft(rect.left),
      top: clampTop(rect.top + rect.height + gap),
    };
  }

  // Otherwise place above the highlighted target if it fits fully
  if (rect.top - gap - cardH >= margin) {
    return {
      left: clampLeft(rect.left),
      top: clampTop(rect.top - gap - cardH),
    };
  }

  // Final guaranteed-in-bounds fallback: dock cleanly at bottom-right
  return { bottom: margin, right: margin };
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
  const [cardSize, setCardSize] = useState<{ width: number; height: number }>({
    width: 368,
    height: 420,
  });
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [domSignals, setDomSignals] = useState<LiveProgressSnapshot['domSignals']>(() =>
    readDomSignals(),
  );
  const agentNameTypedRef = useRef(false);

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

  // Observe real user interactions (typing, clicking Add, verifying payments) so the guide reacts live!
  useEffect(() => {
    if (dismissed) return;

    const refreshSignals = (evt?: Event) => {
      if (evt?.target instanceof HTMLInputElement && evt.target.id === 'quick-agent-name') {
        evt.target.dataset.touched = '1';
        agentNameTypedRef.current = true;
      }
      const next = readDomSignals();
      if (agentNameTypedRef.current) {
        const el = document.getElementById('quick-agent-name') as HTMLInputElement | null;
        if (el && el.value.trim().length >= 2) {
          next.agentNameReady = true;
        }
      }
      setDomSignals(next);
    };

    refreshSignals();
    document.addEventListener('input', refreshSignals, true);
    document.addEventListener('change', refreshSignals, true);
    document.addEventListener('click', refreshSignals, true);

    const pollId = window.setInterval(() => refreshSignals(), 700);
    return () => {
      document.removeEventListener('input', refreshSignals, true);
      document.removeEventListener('change', refreshSignals, true);
      document.removeEventListener('click', refreshSignals, true);
      window.clearInterval(pollId);
    };
  }, [dismissed, location.pathname, stepIndex]);

  const activeStep = SPOTLIGHT_STEPS[stepIndex] ?? SPOTLIGHT_STEPS[0]!;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === SPOTLIGHT_STEPS.length - 1;

  const vaultData = vaultQuery.data?.status === 'ready' ? vaultQuery.data.data : null;
  const snapshot: LiveProgressSnapshot = {
    hasWallet: wallet.isSupportedChain,
    walletShort: wallet.address
      ? `${wallet.address.slice(0, 6)}…${wallet.address.slice(-4)}`
      : '',
    hasVaultFunds: Boolean(vaultData && vaultData.totalBalance > 0n),
    vaultBalanceLabel: vaultData
      ? `${Number(vaultData.totalBalance) / 10 ** vaultData.tokenDecimals} ${vaultData.tokenSymbol}`
      : '0 tUSD8',
    agentCount: agentsQuery.data?.status === 'ready' ? agentsQuery.data.data.length : 0,
    mandateCount: mandatesQuery.data?.status === 'ready' ? mandatesQuery.data.data.length : 0,
    domSignals,
  };

  const stepDone = activeStep.isCompleted(snapshot);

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

  // Re-measure actual rendered card height whenever step or completion state changes
  useEffect(() => {
    if (dismissed || minimized || !cardRef.current) return;
    const measureCard = () => {
      const el = cardRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setCardSize((prev) =>
          Math.abs(prev.width - r.width) < 2 && Math.abs(prev.height - r.height) < 2
            ? prev
            : { width: Math.ceil(r.width), height: Math.ceil(r.height) },
        );
      }
    };
    const raf = window.requestAnimationFrame(measureCard);
    window.addEventListener('resize', measureCard);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', measureCard);
    };
  }, [dismissed, minimized, stepIndex, stepDone]);

  if (dismissed) return null;

  const progressPct = Math.round(((stepIndex + 1) / SPOTLIGHT_STEPS.length) * 100);
  const popoverPosition = computePopoverStyle(targetRect, cardSize);
  const nextStepObj = !isLast ? SPOTLIGHT_STEPS[stepIndex + 1] : null;

  return (
    <>
      {/* Non-Blocking Spotlight Ring Highlighting the Exact Target Input/Button */}
      {!minimized && targetRect ? (
        <div
          aria-hidden="true"
          className={`fixed z-40 pointer-events-none rounded-[4px] border-2 transition-all duration-200 ${
            stepDone
              ? 'border-[#0D3B2E] shadow-[0_0_0_4px_rgba(212,248,87,0.45)]'
              : 'border-[#D4F857] shadow-[0_0_0_4px_rgba(13,59,46,0.35),0_0_24px_rgba(212,248,87,0.45)]'
          }`}
          style={{
            top: targetRect.top - 6,
            left: targetRect.left - 6,
            width: targetRect.width + 12,
            height: targetRect.height + 12,
          }}
        >
          <span className="absolute -top-6 left-0 px-2 py-0.5 bg-[#0D3B2E] text-[#D4F857] font-mono text-[9px] font-semibold uppercase tracking-widest rounded-[2px] whitespace-nowrap shadow">
            {stepDone ? `✓ Step ${stepIndex + 1} Done` : `Step ${stepIndex + 1} · ${activeStep.actionTag}`}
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
              ref={cardRef}
              key="expanded-step-card"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: 0.18 }}
              className="w-[368px] max-w-full max-h-[calc(100vh-2rem)] flex flex-col bg-[#FFFFFF] border border-[#0E1012]/25 shadow-[0_24px_60px_-16px_rgba(11,13,14,0.45)] rounded-[2px] overflow-hidden"
            >
              {/* Obsidian Header */}
              <div className="shrink-0 bg-[#0B0D0E] text-[#F4F3EE] px-4 py-3 space-y-2 border-b border-[#23292B]">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[#D4F857] font-semibold">
                    {stepDone ? (
                      <PartyPopper className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    )}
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

              {/* Body: Switches Dynamically Between Active Coaching & Congratulatory Recap */}
              <div className="p-4 space-y-3 overflow-y-auto min-h-0 flex-1">
                {stepDone ? (
                  <>
                    <div className="p-3 bg-[#0D3B2E] text-[#F4F3EE] rounded-[2px] space-y-1.5">
                      <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-widest text-[#D4F857] font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Task Completed</span>
                      </div>
                      <h3 className="font-display text-lg font-semibold text-[#FFFFFF] leading-snug">
                        {activeStep.congratsTitle}
                      </h3>
                      <p className="text-xs text-[#D8DDD9] leading-relaxed">
                        <strong className="text-[#D4F857]">What you did:</strong>{' '}
                        {activeStep.whatYouDid(snapshot)}
                      </p>
                    </div>

                    <div className="p-3 bg-[#F7F6F2] border border-[#E2DFD7] rounded-[2px] space-y-1">
                      <div className="font-mono text-[10px] uppercase tracking-wider text-[#0D3B2E] font-semibold">
                        {nextStepObj
                          ? `Up Next · Step ${stepIndex + 2}: ${nextStepObj.pageLabel}`
                          : 'All Steps Completed'}
                      </div>
                      <p className="text-xs text-[#56595C] leading-relaxed">
                        {activeStep.whatComesNext}
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-[#0D3B2E]/10 border border-[#0D3B2E]/25 font-mono text-[9px] uppercase tracking-widest text-[#0D3B2E] font-semibold">
                        <MousePointerClick className="w-3 h-3" />
                        {activeStep.actionTag}
                      </span>
                      <span className="font-mono text-[10px] text-[#56595C]">
                        Waiting for you…
                      </span>
                    </div>

                    <div className="space-y-1">
                      <h3 className="font-display text-lg font-semibold text-[#0E1012] leading-snug">
                        {activeStep.title}
                      </h3>
                      <p className="text-xs text-[#0E1012] leading-relaxed">
                        {activeStep.instruction}
                      </p>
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
                  </>
                )}
              </div>

              {/* Navigation Footer — Honest Guide Controls */}
              <div className="shrink-0 px-4 py-3 bg-[#F7F6F2] border-t border-[#E2DFD7] flex items-center justify-between gap-2">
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
                    Finish Guide ✓
                  </button>
                ) : stepDone ? (
                  <button
                    type="button"
                    onClick={() => goToStep(stepIndex + 1)}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 bg-[#0D3B2E] text-[#D4F857] hover:bg-[#0A2E24] font-mono text-[10px] font-semibold uppercase tracking-wider cursor-pointer rounded-[2px]"
                  >
                    Continue to Step {stepIndex + 2}
                    <ArrowRight className="w-3 h-3" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => goToStep(stepIndex + 1)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 border border-[#E2DFD7] bg-white text-[#56595C] hover:text-[#0E1012] hover:border-[#0E1012] font-mono text-[10px] uppercase tracking-wider cursor-pointer rounded-[2px]"
                  >
                    Skip Step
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

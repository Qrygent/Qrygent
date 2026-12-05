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
  Navigation,
  PartyPopper,
  Sparkles,
  X,
} from 'lucide-react';
import { envConfig } from '../../config/env';
import {
  useAgents,
  useMandates,
  useVaultSummary,
  useWalletNetwork,
} from '../../hooks/useQrygentData';

const DISMISSED_KEY = 'qrygent_setup_guide_dismissed_v2';
const STEP_INDEX_KEY = 'qrygent_setup_guide_step_v2';

interface LiveProgressSnapshot {
  hasWallet: boolean;
  walletShort: string;
  isVaultOwner: boolean;
  hasVaultFunds: boolean;
  vaultBalanceLabel: string;
  agentCount: number;
  mandateCount: number;
  domSignals: {
    vaultAmountTyped: boolean;
    vaultDeposited: boolean;
    mandateAgentFilled: boolean;
    mandateRecipientAdded: boolean;
    mandateLimitsFilled: boolean;
    mandateValidatedOrCreated: boolean;
    paymentTested: boolean;
  };
}

interface TargetResolution {
  isNavStep: boolean;
  selector: string;
  actionTag: string;
  title: string;
  instruction: string;
  fallbackRoute?: string;
  fallbackLabel?: string;
}

interface SpotlightStep {
  id: string;
  pageLabel: string;
  hint?: string;
  showFaucet?: boolean;
  isCompleted: (ctx: LiveProgressSnapshot) => boolean;
  resolveTarget: (ctx: LiveProgressSnapshot, pathname: string) => TargetResolution;
  congratsTitle: string;
  whatYouDid: (ctx: LiveProgressSnapshot) => string;
  whatComesNext: string;
}

const BYTES32_RE = /^0x[0-9a-fA-F]{64}$/;

function isVaultTabActive(pathname: string): boolean {
  return pathname === '/app/vault' || pathname === '/app/vault/';
}

function isMandatesTabActive(pathname: string): boolean {
  return pathname.startsWith('/app/mandates');
}

function isAgentsPageActive(pathname: string): boolean {
  return pathname.startsWith('/app/agents');
}

function isPaymentsPageActive(pathname: string): boolean {
  return pathname.startsWith('/app/payments');
}

const SPOTLIGHT_STEPS: SpotlightStep[] = [
  {
    id: 'wallet',
    pageLabel: 'Wallet',
    showFaucet: true,
    isCompleted: (ctx) => ctx.hasWallet,
    resolveTarget: () => ({
      isNavStep: false,
      selector: '[data-tour="wallet-connect"]',
      actionTag: 'CONNECT WALLET',
      title: 'Connect MetaMask to QDay Aevum',
      instruction:
        'Click "Connect EVM Wallet" in the glowing sidebar box to connect on Chain 44005.',
    }),
    congratsTitle: 'Wallet connected!',
    whatYouDid: (ctx) =>
      `Linked ${ctx.walletShort || 'MetaMask'} on QDay Aevum (44005) with live tUSD8 & gas reads.`,
    whatComesNext:
      'Next: open Vault & Spending Rules to deploy your personal QrygentVault.',
  },
  {
    id: 'deploy-vault',
    pageLabel: 'Your Vault',
    hint: 'Deploy takes 1 MetaMask confirmation so your wallet owns all deposits & rules.',
    isCompleted: (ctx) => ctx.isVaultOwner,
    resolveTarget: (_ctx, pathname) => {
      if (isMandatesTabActive(pathname)) {
        return {
          isNavStep: true,
          selector: '[data-tour="tab-vault"]',
          actionTag: 'CLICK TAB',
          title: 'Switch to Vault Custody Tab',
          instruction: 'Click the highlighted "Vault Custody (Deposit / Withdraw)" tab above.',
          fallbackRoute: '/app/vault',
          fallbackLabel: 'Open Vault Custody →',
        };
      }
      if (!isVaultTabActive(pathname)) {
        return {
          isNavStep: true,
          selector: '[data-tour="nav-vault"]',
          actionTag: 'OPEN VAULT',
          title: 'Go to Vault & Spending Rules',
          instruction: 'Click "02 · Vault & Spending Rules" in the glowing left sidebar.',
          fallbackRoute: '/app/vault',
          fallbackLabel: 'Open Vault Custody →',
        };
      }
      return {
        isNavStep: false,
        selector: '[data-tour="factory-vault-banner"]',
        actionTag: '1-CLICK DEPLOY',
        title: 'Deploy Your Own QrygentVault',
        instruction:
          'Click "Deploy My Own Vault (1 Click)" so your wallet owns its own isolated vault.',
      };
    },
    congratsTitle: 'Personal vault active!',
    whatYouDid: () =>
      'Confirmed ownership of your QrygentVault paired with your live PQC verifier.',
    whatComesNext: 'Next: deposit test tUSD8 tokens into your vault.',
  },
  {
    id: 'vault-deposit',
    pageLabel: 'Deposit tUSD8',
    hint: 'Approve ERC-20 allowance, then confirm deposit into QrygentVault.',
    isCompleted: (ctx) => ctx.hasVaultFunds || ctx.domSignals.vaultDeposited,
    resolveTarget: (ctx, pathname) => {
      if (isMandatesTabActive(pathname)) {
        return {
          isNavStep: true,
          selector: '[data-tour="tab-vault"]',
          actionTag: 'CLICK TAB',
          title: 'Switch to Vault Custody Tab',
          instruction: 'Click the highlighted "Vault Custody" tab above.',
          fallbackRoute: '/app/vault',
          fallbackLabel: 'Open Vault Custody →',
        };
      }
      if (!isVaultTabActive(pathname)) {
        return {
          isNavStep: true,
          selector: '[data-tour="nav-vault"]',
          actionTag: 'OPEN VAULT',
          title: 'Go to Vault Custody',
          instruction: 'Click "02 · Vault & Spending Rules" in the sidebar.',
          fallbackRoute: '/app/vault',
          fallbackLabel: 'Open Vault Custody →',
        };
      }
      if (!ctx.domSignals.vaultAmountTyped) {
        return {
          isNavStep: false,
          selector: '[data-tour="vault-amount"]',
          actionTag: 'ENTER AMOUNT',
          title: 'Enter Deposit Amount',
          instruction: 'Type a test amount of tUSD8 to deposit (for example: 1).',
        };
      }
      return {
        isNavStep: false,
        selector: '[data-tour="vault-submit"]',
        actionTag: 'SUBMIT DEPOSIT',
        title: 'Approve & Deposit Test Tokens',
        instruction:
          'Click "Approve & Deposit Test Tokens" and confirm both MetaMask prompts.',
      };
    },
    congratsTitle: 'Vault funded!',
    whatYouDid: (ctx) =>
      `Confirmed ${ctx.vaultBalanceLabel} inside your QrygentVault contract.`,
    whatComesNext: 'Next: go to Agent ID Cards to issue a real ML-DSA-65 identity.',
  },
  {
    id: 'agent-register',
    pageLabel: 'Agent ID',
    hint: 'Creates a real 1,952-byte FIPS 204 ML-DSA-65 public key with 1 free signature.',
    isCompleted: (ctx) => ctx.agentCount > 0,
    resolveTarget: (_ctx, pathname) => {
      if (!isAgentsPageActive(pathname)) {
        return {
          isNavStep: true,
          selector: '[data-tour="nav-agents"]',
          actionTag: 'OPEN AGENTS',
          title: 'Go to Agent ID Cards',
          instruction: 'Click "03 · Agent ID Cards" in the highlighted left sidebar.',
          fallbackRoute: '/app/agents',
          fallbackLabel: 'Open Agent ID Cards →',
        };
      }
      return {
        isNavStep: false,
        selector: '[data-tour="agent-quick-card"]',
        actionTag: 'REGISTER KEY',
        title: 'Issue ML-DSA-65 Agent Key',
        instruction:
          'Edit the bot name if you like, then click "1-Click Create & Register AI Agent".',
      };
    },
    congratsTitle: 'Quantum-safe Agent registered!',
    whatYouDid: (ctx) =>
      `Registered a real ML-DSA-65 keypair (${ctx.agentCount} active agent${ctx.agentCount === 1 ? '' : 's'}).`,
    whatComesNext:
      'Next: set your on-chain Spending Rules (agent + approved recipient allowlist).',
  },
  {
    id: 'mandate-recipient',
    pageLabel: 'Allowlist',
    hint: 'Any payout to an address outside this list reverts on-chain with RecipientNotAllowed().',
    isCompleted: (ctx) => ctx.mandateCount > 0 || ctx.domSignals.mandateRecipientAdded,
    resolveTarget: (ctx, pathname) => {
      if (isVaultTabActive(pathname)) {
        return {
          isNavStep: true,
          selector: '[data-tour="tab-mandates"]',
          actionTag: 'CLICK TAB',
          title: 'Open AI Spending Rules Tab',
          instruction: 'Click the highlighted "AI Spending Rules (Mandates)" tab.',
          fallbackRoute: '/app/mandates',
          fallbackLabel: 'Open Spending Rules →',
        };
      }
      if (!isMandatesTabActive(pathname)) {
        return {
          isNavStep: true,
          selector: '[data-tour="nav-vault"]',
          actionTag: 'OPEN RULES',
          title: 'Open Vault & Spending Rules',
          instruction: 'Click "02 · Vault & Spending Rules" in the sidebar.',
          fallbackRoute: '/app/mandates',
          fallbackLabel: 'Open Spending Rules →',
        };
      }
      if (!ctx.domSignals.mandateAgentFilled) {
        return {
          isNavStep: false,
          selector: '[data-tour="mandate-agent"]',
          actionTag: 'SELECT AGENT',
          title: 'Select Your AI Agent',
          instruction:
            'Pick your registered ML-DSA-65 agent from the dropdown (or paste its 0x… ID).',
        };
      }
      return {
        isNavStep: false,
        selector: '[data-tour="mandate-recipient"]',
        actionTag: 'PASTE & + ADD',
        title: 'Add an Approved Recipient',
        instruction:
          'Click "Use my connected wallet" or paste a 0x… address, then click "+ Add".',
      };
    },
    congratsTitle: 'Recipient allowlisted!',
    whatYouDid: () =>
      'Locked an approved destination address into your mandate allowlist.',
    whatComesNext: 'Next: set Max/Payment, Budget & Expiry and create the rule.',
  },
  {
    id: 'mandate-submit',
    pageLabel: 'Spending Cap',
    isCompleted: (ctx) => ctx.mandateCount > 0 || ctx.domSignals.mandateValidatedOrCreated,
    resolveTarget: (ctx, pathname) => {
      if (isVaultTabActive(pathname)) {
        return {
          isNavStep: true,
          selector: '[data-tour="tab-mandates"]',
          actionTag: 'CLICK TAB',
          title: 'Open AI Spending Rules Tab',
          instruction: 'Click the highlighted "AI Spending Rules (Mandates)" tab.',
          fallbackRoute: '/app/mandates',
          fallbackLabel: 'Open Spending Rules →',
        };
      }
      if (!isMandatesTabActive(pathname)) {
        return {
          isNavStep: true,
          selector: '[data-tour="nav-vault"]',
          actionTag: 'OPEN RULES',
          title: 'Go to AI Spending Rules',
          instruction: 'Click "02 · Vault & Spending Rules" in the sidebar.',
          fallbackRoute: '/app/mandates',
          fallbackLabel: 'Open Spending Rules →',
        };
      }
      if (!ctx.domSignals.mandateLimitsFilled) {
        return {
          isNavStep: false,
          selector: '[data-tour="mandate-limits"]',
          actionTag: 'ENTER LIMITS',
          title: 'Set Caps & Expiry',
          instruction:
            'Enter Max/Payment (e.g. 0.25), Aggregate Budget (1), and a future Expiry.',
        };
      }
      return {
        isNavStep: false,
        selector: '[data-tour="mandate-submit"]',
        actionTag: 'CREATE RULE',
        title: 'Write Mandate On-Chain',
        instruction:
          'Click the highlighted submit button to create your mandate on QrygentVault.',
      };
    },
    congratsTitle: 'Spending rule active!',
    whatYouDid: (ctx) =>
      ctx.mandateCount > 0
        ? `Created ${ctx.mandateCount} on-chain spending mandate(s) enforced by Solidity.`
        : 'Validated your mandate limits into exact uint256 base units.',
    whatComesNext:
      'Finally: open Payment Inspector to run the live Prompt-Injection Arena.',
  },
  {
    id: 'payments-test',
    pageLabel: 'Test & Settle',
    hint: 'You can also export a signed JSON audit proof after testing.',
    isCompleted: (ctx) => ctx.domSignals.paymentTested,
    resolveTarget: (_ctx, pathname) => {
      if (!isPaymentsPageActive(pathname)) {
        return {
          isNavStep: true,
          selector: '[data-tour="nav-payments"]',
          actionTag: 'OPEN INSPECTOR',
          title: 'Go to Payment Inspector',
          instruction: 'Click "04 · Payment Inspector" in the highlighted left sidebar.',
          fallbackRoute: '/app/payments',
          fallbackLabel: 'Open Payment Inspector →',
        };
      }
      return {
        isNavStep: false,
        selector: '[data-tour="payments-simulator"]',
        actionTag: 'LAUNCH LIVE',
        title: 'Test Prompt-Injection Arena',
        instruction:
          'Pick any attack or clean payout scenario and click the Launch button to verify live.',
      };
    },
    congratsTitle: 'Walkthrough complete!',
    whatYouDid: () =>
      'Verified a real 3,309-byte ML-DSA-65 signature live against the PQC verifier.',
    whatComesNext:
      'Execute authorized payouts on-chain or export your JSON audit proof.',
  },
];

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

function findVisibleTourElement(selector: string): HTMLElement | null {
  const matches = Array.from(document.querySelectorAll(selector)) as HTMLElement[];
  for (const el of matches) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      return el;
    }
  }
  return matches[0] ?? null;
}

function readDomSignals(): LiveProgressSnapshot['domSignals'] {
  if (typeof document === 'undefined') {
    return {
      vaultAmountTyped: false,
      vaultDeposited: false,
      mandateAgentFilled: false,
      mandateRecipientAdded: false,
      mandateLimitsFilled: false,
      mandateValidatedOrCreated: false,
      paymentTested: false,
    };
  }

  const vaultInput = document.getElementById('vault-amount') as HTMLInputElement | null;
  const vaultPanel = document.querySelector(
    '[data-tour="vault-deposit-panel"]',
  ) as HTMLElement | null;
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
    vaultDeposited: vaultPanel?.dataset.tourDeposited === '1',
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
  const margin = 14;
  const gap = 14;
  const cardW = Math.min(measuredCardSize.width || 296, vw - margin * 2);
  const cardH = Math.min(measuredCardSize.height || 215, vh - margin * 2);

  const clampTop = (desired: number) => Math.max(margin, Math.min(vh - cardH - margin, desired));
  const clampLeft = (desired: number) => Math.max(margin, Math.min(vw - cardW - margin, desired));

  // Right of spotlight
  if (rect.left + rect.width + gap + cardW + margin <= vw) {
    return {
      left: clampLeft(rect.left + rect.width + gap),
      top: clampTop(rect.top),
    };
  }

  // Left of spotlight
  if (rect.left - gap - cardW >= margin) {
    return {
      left: clampLeft(rect.left - gap - cardW),
      top: clampTop(rect.top),
    };
  }

  // Below spotlight
  if (rect.top + rect.height + gap + cardH + margin <= vh) {
    return {
      left: clampLeft(rect.left),
      top: clampTop(rect.top + rect.height + gap),
    };
  }

  // Above spotlight
  if (rect.top - gap - cardH >= margin) {
    return {
      left: clampLeft(rect.left),
      top: clampTop(rect.top - gap - cardH),
    };
  }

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
    width: 296,
    height: 215,
  });
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [domSignals, setDomSignals] = useState<LiveProgressSnapshot['domSignals']>(() =>
    readDomSignals(),
  );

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

  // Allow Escape key to minimize without losing progress
  useEffect(() => {
    if (dismissed || minimized) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMinimized(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dismissed, minimized]);

  // Observe real user interactions (inputs, clicks, transactions)
  useEffect(() => {
    if (dismissed) return;

    const refreshSignals = () => {
      setDomSignals(readDomSignals());
    };

    refreshSignals();
    document.addEventListener('input', refreshSignals, true);
    document.addEventListener('change', refreshSignals, true);
    document.addEventListener('click', refreshSignals, true);

    const pollId = window.setInterval(refreshSignals, 650);
    return () => {
      document.removeEventListener('input', refreshSignals, true);
      document.removeEventListener('change', refreshSignals, true);
      document.removeEventListener('click', refreshSignals, true);
      window.clearInterval(pollId);
    };
  }, [dismissed, location.pathname, stepIndex]);

  const vaultData = vaultQuery.data?.status === 'ready' ? vaultQuery.data.data : null;
  const isVaultOwner = Boolean(
    !envConfig.factoryAddress ||
      (wallet.address &&
        vaultData?.ownerAddress &&
        wallet.address.toLowerCase() === vaultData.ownerAddress.toLowerCase()),
  );

  const snapshot: LiveProgressSnapshot = {
    hasWallet: wallet.isSupportedChain,
    walletShort: wallet.address
      ? `${wallet.address.slice(0, 6)}…${wallet.address.slice(-4)}`
      : '',
    isVaultOwner,
    hasVaultFunds: Boolean(vaultData && vaultData.totalBalance > 0n),
    vaultBalanceLabel: vaultData
      ? `${Number(vaultData.totalBalance) / 10 ** vaultData.tokenDecimals} ${vaultData.tokenSymbol}`
      : '0 tUSD8',
    agentCount: agentsQuery.data?.status === 'ready' ? agentsQuery.data.data.length : 0,
    mandateCount: mandatesQuery.data?.status === 'ready' ? mandatesQuery.data.data.length : 0,
    domSignals,
  };

  const activeStep = SPOTLIGHT_STEPS[stepIndex] ?? SPOTLIGHT_STEPS[0]!;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === SPOTLIGHT_STEPS.length - 1;

  const targetMeta = activeStep.resolveTarget(snapshot, location.pathname);
  const stepDone = activeStep.isCompleted(snapshot);

  // Measure target element & keep spotlight locked on scroll/resize
  const measureTarget = useCallback(
    (shouldScroll: boolean) => {
      if (dismissed || minimized) {
        setTargetRect(null);
        return;
      }
      const el = findVisibleTourElement(targetMeta.selector);
      if (!el) {
        setTargetRect(null);
        return;
      }

      if (shouldScroll) {
        try {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } catch {
          // Non-browser test environment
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
    [dismissed, minimized, targetMeta.selector],
  );

  useEffect(() => {
    if (dismissed || minimized) {
      setTargetRect(null);
      return;
    }

    const timer = window.setTimeout(() => measureTarget(true), 100);
    const secondMeasure = window.setTimeout(() => measureTarget(false), 400);

    const onViewportChange = () => measureTarget(false);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);

    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(secondMeasure);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  }, [dismissed, location.pathname, measureTarget, minimized, stepIndex, targetMeta.selector]);

  // Measure rendered card height cleanly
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
  }, [dismissed, minimized, stepIndex, stepDone, targetMeta.selector]);

  const goToStep = (nextIndex: number) => {
    const clamped = Math.max(0, Math.min(SPOTLIGHT_STEPS.length - 1, nextIndex));
    // Intentionally do NOT auto-navigate — direct the user cleanly to click the next nav/tab item!
    setStepIndex(clamped);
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
  const popoverPosition = computePopoverStyle(targetRect, cardSize);
  const nextStepObj = !isLast ? SPOTLIGHT_STEPS[stepIndex + 1] : null;

  // 4-panel dark spotlight cutout coordinates (leaves highlighted component bright & clickable)
  const pad = 6;
  const spotTop = targetRect ? Math.max(0, targetRect.top - pad) : 0;
  const spotLeft = targetRect ? Math.max(0, targetRect.left - pad) : 0;
  const spotRight = targetRect ? targetRect.left + targetRect.width + pad : 0;
  const spotBottom = targetRect ? targetRect.top + targetRect.height + pad : 0;
  const spotHeight = Math.max(0, spotBottom - spotTop);

  return (
    <>
      {/* Dark Cutout Backdrop (~56% dim outside spotlight, zero dim on active interactive component) */}
      {!minimized ? (
        targetRect ? (
          <div aria-hidden="true" className="fixed inset-0 z-40 pointer-events-none">
            <div
              className="fixed top-0 left-0 right-0 bg-[#07090A]/55 transition-all duration-200"
              style={{ height: spotTop }}
            />
            <div
              className="fixed left-0 right-0 bottom-0 bg-[#07090A]/55 transition-all duration-200"
              style={{ top: spotBottom }}
            />
            <div
              className="fixed left-0 bg-[#07090A]/55 transition-all duration-200"
              style={{ top: spotTop, height: spotHeight, width: spotLeft }}
            />
            <div
              className="fixed right-0 bg-[#07090A]/55 transition-all duration-200"
              style={{ top: spotTop, height: spotHeight, left: spotRight }}
            />

            {/* Crisp Highlight Aperture Ring */}
            <div
              className={`fixed rounded-[3px] border-2 transition-all duration-200 ${
                stepDone
                  ? 'border-[#D4F857] shadow-[0_0_0_2px_rgba(13,59,46,0.9),0_0_20px_rgba(212,248,87,0.45)]'
                  : 'border-[#D4F857] shadow-[0_0_24px_rgba(212,248,87,0.5)]'
              }`}
              style={{
                top: spotTop,
                left: spotLeft,
                width: Math.max(0, spotRight - spotLeft),
                height: spotHeight,
              }}
            >
              <span className="absolute -top-5 left-0 px-1.5 py-0.5 bg-[#0D3B2E] text-[#D4F857] font-mono text-[9px] font-semibold uppercase tracking-wider rounded-[2px] whitespace-nowrap shadow">
                {stepDone
                  ? `✓ Step ${stepIndex + 1} Done`
                  : `${targetMeta.isNavStep ? 'Go Here' : `Step ${stepIndex + 1}`} · ${targetMeta.actionTag}`}
              </span>
            </div>
          </div>
        ) : (
          <div
            aria-hidden="true"
            className="fixed inset-0 z-40 pointer-events-none bg-[#07090A]/35 transition-opacity duration-200"
          />
        )
      ) : null}

      {/* Compact Dark Floating Guide Card or Minimized Pill */}
      <aside
        aria-label="Interactive setup tutorial"
        className="fixed z-50 max-w-[calc(100vw-1.5rem)] transition-all duration-200"
        style={minimized ? { bottom: 14, right: 14 } : popoverPosition}
      >
        <AnimatePresence initial={false}>
          {minimized ? (
            <motion.button
              key="minimized-pill"
              type="button"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: 0.14 }}
              onClick={() => setMinimized(false)}
              className="flex items-center gap-2 px-3.5 py-2 bg-[#0B0D0E] text-[#F4F3EE] border border-[#D4F857]/45 hover:border-[#D4F857] shadow-xl rounded-[2px] cursor-pointer transition-colors"
            >
              <BookOpen className="w-3.5 h-3.5 text-[#D4F857]" />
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
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: 0.16 }}
              className="w-[296px] max-w-full max-h-[calc(100vh-1.5rem)] flex flex-col bg-[#0E1314]/95 text-[#F4F3EE] border border-[#D4F857]/45 shadow-[0_20px_50px_-12px_rgba(0,0,0,0.75)] backdrop-blur-sm rounded-[2px] overflow-hidden"
            >
              {/* Compact Header */}
              <div className="shrink-0 px-3 py-2 border-b border-[#23292B] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#D4F857] font-semibold">
                    {stepDone ? (
                      <PartyPopper className="w-3 h-3 shrink-0" />
                    ) : targetMeta.isNavStep ? (
                      <Navigation className="w-3 h-3 shrink-0" />
                    ) : (
                      <Sparkles className="w-3 h-3 shrink-0" />
                    )}
                    <span>
                      Step {stepIndex + 1}/{SPOTLIGHT_STEPS.length} · {activeStep.pageLabel}
                    </span>
                  </div>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => setMinimized(true)}
                      aria-label="Minimize setup guide"
                      title="Minimize (Esc)"
                      className="p-1 text-[#98A09E] hover:text-[#F4F3EE] cursor-pointer"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={handleExit}
                      aria-label="Exit setup guide"
                      title="Exit guide"
                      className="p-1 text-[#98A09E] hover:text-[#F4F3EE] cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                <div className="h-0.5 w-full bg-[#23292B] overflow-hidden rounded-full">
                  <div
                    className="h-full bg-[#D4F857] transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              {/* Compact Body */}
              <div className="p-3 space-y-2 overflow-y-auto min-h-0 flex-1">
                {stepDone ? (
                  <>
                    <div className="p-2.5 bg-[#0D3B2E]/90 border border-[#D4F857]/35 rounded-[2px] space-y-1">
                      <div className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-widest text-[#D4F857] font-semibold">
                        <CheckCircle2 className="w-3 h-3 shrink-0" />
                        <span>Task Completed</span>
                      </div>
                      <h3 className="font-display text-sm font-semibold text-white leading-snug">
                        {activeStep.congratsTitle}
                      </h3>
                      <p className="text-[11px] text-[#D8DDD9] leading-snug">
                        <strong className="text-[#D4F857]">Done:</strong>{' '}
                        {activeStep.whatYouDid(snapshot)}
                      </p>
                    </div>
                    <p className="text-[11px] text-[#C8CECC] leading-snug">
                      <strong className="text-[#D4F857]">
                        {nextStepObj ? `Next (${stepIndex + 2}/7):` : 'Ready:'}
                      </strong>{' '}
                      {activeStep.whatComesNext}
                    </p>
                  </>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#0D3B2E] border border-[#D4F857]/30 font-mono text-[9px] uppercase tracking-wider text-[#D4F857] font-semibold">
                        <MousePointerClick className="w-2.5 h-2.5" />
                        {targetMeta.actionTag}
                      </span>
                      <span className="font-mono text-[9px] text-[#98A09E]">
                        {targetMeta.isNavStep ? 'Click menu item' : 'Your turn'}
                      </span>
                    </div>

                    <div className="space-y-0.5">
                      <h3 className="font-display text-sm font-semibold text-white leading-snug">
                        {targetMeta.title}
                      </h3>
                      <p className="text-[11px] text-[#D8DDD9] leading-relaxed">
                        {targetMeta.instruction}
                      </p>
                    </div>

                    {!targetMeta.isNavStep && activeStep.hint ? (
                      <p className="text-[10px] text-[#98A09E] border-l-2 border-[#2C3335] pl-2 leading-snug">
                        {activeStep.hint}
                      </p>
                    ) : null}

                    {activeStep.showFaucet ? (
                      <a
                        href="https://faucet.qday.info/en"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-[10px] text-[#D4F857] hover:underline"
                      >
                        Claim free tQDAY &amp; tUSD8 Faucet
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    ) : null}

                    {targetMeta.isNavStep && !targetRect && targetMeta.fallbackRoute ? (
                      <button
                        type="button"
                        onClick={() => navigate(targetMeta.fallbackRoute!)}
                        className="w-full py-1.5 px-2.5 bg-[#192122] border border-[#D4F857]/35 text-[#D4F857] hover:bg-[#0D3B2E] font-mono text-[10px] uppercase tracking-wider cursor-pointer rounded-[2px]"
                      >
                        {targetMeta.fallbackLabel ?? 'Open Page →'}
                      </button>
                    ) : null}
                  </>
                )}
              </div>

              {/* Compact Footer */}
              <div className="shrink-0 px-3 py-2 bg-[#0B0D0E] border-t border-[#23292B] flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isFirst}
                    onClick={() => goToStep(stepIndex - 1)}
                    className="inline-flex items-center gap-1 px-2 py-1 border border-[#23292B] bg-[#121617] text-[#C8CECC] hover:text-white font-mono text-[10px] uppercase disabled:opacity-35 cursor-pointer rounded-[2px]"
                  >
                    <ArrowLeft className="w-2.5 h-2.5" />
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={handleExit}
                    className="px-1.5 py-1 font-mono text-[10px] text-[#98A09E] hover:text-white underline cursor-pointer"
                  >
                    Exit
                  </button>
                </div>

                {isLast ? (
                  <button
                    type="button"
                    onClick={handleExit}
                    className="px-2.5 py-1 bg-[#D4F857] text-[#0B0D0E] hover:bg-[#e1fc83] font-mono text-[10px] font-semibold uppercase tracking-wider cursor-pointer rounded-[2px]"
                  >
                    Finish ✓
                  </button>
                ) : stepDone ? (
                  <button
                    type="button"
                    onClick={() => goToStep(stepIndex + 1)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#D4F857] text-[#0B0D0E] hover:bg-[#e1fc83] font-mono text-[10px] font-semibold uppercase tracking-wider cursor-pointer rounded-[2px]"
                  >
                    Next Step ({stepIndex + 2})
                    <ArrowRight className="w-2.5 h-2.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => goToStep(stepIndex + 1)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#23292B] bg-[#121617] text-[#98A09E] hover:text-white font-mono text-[10px] uppercase tracking-wider cursor-pointer rounded-[2px]"
                  >
                    Skip
                    <ArrowRight className="w-2.5 h-2.5" />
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

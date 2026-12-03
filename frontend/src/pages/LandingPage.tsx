import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  ArrowUpRight,
  ExternalLink,
  KeyRound,
  Lock,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { QrygentMark } from '../components/brand/QrygentMark';
import { HeroAuthorizationSandbox } from '../components/landing/HeroAuthorizationSandbox';

const REVEAL_EASE = [0.22, 1, 0.36, 1] as const;

const THREE_STEPS = [
  {
    num: '01',
    eyebrow: 'Self-Custodial Treasury',
    title: 'Fund Your Vault',
    description:
      'Deposit tUSD8 test stablecoins into your QrygentVault smart contract on QDay Aevum Testnet. You retain full owner custody and can withdraw idle liquidity at any time—no AI bot or verifier ever holds your master wallet key.',
    meta: 'QrygentVault.deposit(tUSD8, amount)',
  },
  {
    num: '02',
    eyebrow: 'Bounded Agent Allowance',
    title: 'Mint an AI Spending Rule',
    description:
      'Register your agent’s NIST FIPS 204 ML-DSA-65 public key and create an on-chain spending mandate locking approved merchant addresses, single-payment cap, aggregate budget, and expiration timestamp.',
    meta: 'createMandate(mandateId, agentId, allowlist, cap, budget, expiry)',
  },
  {
    num: '03',
    eyebrow: 'Two-Layer Authorization',
    title: 'Verify, Attest & Settle',
    description:
      'When your AI agent requests a payment, pqc-service verifies its 3,309-byte ML-DSA-65 signature and issues a 120-second EIP-712 attestation. QrygentVault then independently enforces every spending rule on-chain before transferring tokens.',
    meta: 'executePayment(request, attestation, verifierSig)',
  },
];

export function LandingPage() {
  const scrollToSandbox = () => {
    const el = document.getElementById('sandbox');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F6F2] text-[#0E1012] flex flex-col">
      {/* Sticky Glassmorphic Architectural Header */}
      <header className="sticky top-0 z-40 bg-[#F7F6F2]/88 backdrop-blur-md border-b border-[#E2DFD7]">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
          <Link to="/" aria-label="Qrygent home" className="shrink-0">
            <QrygentMark />
          </Link>

          <nav
            aria-label="Landing page sections"
            className="hidden md:flex items-center gap-7 text-xs font-medium text-[#56595C]"
          >
            <a href="#overview" className="hover:text-[#0E1012] transition-colors">
              Overview
            </a>
            <a href="#why-qrygent" className="hover:text-[#0E1012] transition-colors">
              Why Qrygent
            </a>
            <a href="#how-it-works" className="hover:text-[#0E1012] transition-colors">
              How It Works
            </a>
            <a href="#security-model" className="hover:text-[#0E1012] transition-colors">
              Security Model
            </a>
          </nav>

          <div className="flex items-center gap-3">
            <span className="hidden xl:inline-flex items-center gap-2 px-3 py-1.5 border border-[#E2DFD7] bg-[#FFFFFF] font-mono text-[10px] uppercase tracking-wider text-[#0E1012]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#0D3B2E]" aria-hidden="true" />
              QDay Aevum Testnet · Chain 44005
            </span>
            <Link
              to="/app"
              className="group inline-flex items-center gap-2 px-4 py-2.5 bg-[#0D3B2E] text-[#D4F857] hover:bg-[#0A2E24] font-mono text-[11px] font-semibold uppercase tracking-wider transition-colors rounded-[2px]"
            >
              <span>Launch Live Vault</span>
              <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Section — Full-Bleed Architectural Split */}
        <section
          id="overview"
          className="relative bg-atelier-grid border-b border-[#E2DFD7] overflow-hidden"
        >
          <div className="max-w-[1360px] mx-auto px-4 sm:px-8 py-14 sm:py-20 lg:py-24">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
              {/* Left Editorial Narrative */}
              <div className="lg:col-span-6 space-y-7">
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45, ease: REVEAL_EASE }}
                  className="inline-flex items-center gap-2 px-3 py-1 border border-[#0D3B2E]/25 bg-[#0D3B2E]/[0.06] font-mono text-[10px] uppercase tracking-[0.16em] text-[#0D3B2E] font-semibold"
                >
                  Post-Quantum Agent Payments · NIST FIPS 204
                </motion.div>

                <div className="overflow-hidden">
                  <motion.h1
                    initial={{ opacity: 0, y: 28 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.65, delay: 0.08, ease: REVEAL_EASE }}
                    className="hero-display font-semibold text-[#0E1012]"
                  >
                    Give AI agents a safe allowance.{' '}
                    <span className="italic font-normal text-[#0D3B2E]">
                      Never your whole wallet.
                    </span>
                  </motion.h1>
                </div>

                <motion.p
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.55, delay: 0.18, ease: REVEAL_EASE }}
                  className="text-base sm:text-lg text-[#56595C] leading-relaxed max-w-xl"
                >
                  Qrygent is programmable payment infrastructure for autonomous software. It pairs
                  quantum-resistant <strong className="text-[#0E1012]">ML-DSA-65</strong> agent
                  identities with hard <strong className="text-[#0E1012]">QrygentVault</strong>{' '}
                  smart-contract spending rules—so a prompt injection or runaway loop can never
                  drain your treasury.
                </motion.p>

                <motion.div
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5, delay: 0.28, ease: REVEAL_EASE }}
                  className="flex flex-wrap items-center gap-3 pt-1"
                >
                  <Link
                    to="/app"
                    className="group inline-flex items-center gap-2.5 px-6 py-3.5 bg-[#0D3B2E] text-[#D4F857] hover:bg-[#0A2E24] font-mono text-xs font-semibold uppercase tracking-wider transition-colors rounded-[2px]"
                  >
                    <span>Open Qrygent Vault</span>
                    <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                  </Link>
                  <button
                    type="button"
                    onClick={scrollToSandbox}
                    className="inline-flex items-center gap-2 px-5 py-3.5 bg-[#FFFFFF] border border-[#E2DFD7] hover:border-[#0E1012] text-[#0E1012] font-mono text-xs font-medium uppercase tracking-wider transition-colors cursor-pointer rounded-[2px]"
                  >
                    <span>Explore Interactive Demo</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </motion.div>

                {/* Banknote Precision Spec Strip */}
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.5, delay: 0.36 }}
                  className="pt-6 border-t border-[#E2DFD7] grid grid-cols-3 gap-4 font-mono"
                >
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-[#56595C]">
                      Agent Identity
                    </div>
                    <div className="text-sm sm:text-base font-semibold text-[#0E1012] mt-1 tabular-nums">
                      ML-DSA-65
                    </div>
                    <div className="text-[10px] text-[#56595C]">1,952 B PubKey</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-[#56595C]">
                      Attestation TTL
                    </div>
                    <div className="text-sm sm:text-base font-semibold text-[#0E1012] mt-1 tabular-nums">
                      ≤ 120 sec
                    </div>
                    <div className="text-[10px] text-[#56595C]">Scoped EIP-712</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-[#56595C]">
                      Live Testnet
                    </div>
                    <div className="text-sm sm:text-base font-semibold text-[#0D3B2E] mt-1 tabular-nums">
                      Chain 44005
                    </div>
                    <div className="text-[10px] text-[#56595C]">QDay Aevum</div>
                  </div>
                </motion.div>
              </div>

              {/* Right Column — Hero Interactive Authorization Sandbox */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.65, delay: 0.2, ease: REVEAL_EASE }}
                className="lg:col-span-6"
              >
                <HeroAuthorizationSandbox />
              </motion.div>
            </div>
          </div>
        </section>

        {/* Bento Grid — "Why Standard Agent Wallets Fail" */}
        <section id="why-qrygent" className="border-b border-[#E2DFD7] bg-[#F7F6F2]">
          <div className="max-w-[1360px] mx-auto px-4 sm:px-8 py-16 sm:py-24 space-y-10">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div className="space-y-2 max-w-2xl">
                <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#0D3B2E] font-semibold">
                  The Architectural Gap
                </div>
                <h2 className="font-display text-3xl sm:text-5xl font-semibold text-[#0E1012]">
                  Why standard agent wallets fail.
                </h2>
              </div>
              <p className="text-sm text-[#56595C] max-w-md leading-relaxed">
                Handing an autonomous agent a raw EOA private key means one hallucination, prompt
                injection, or leaked key compromises your entire balance. Qrygent separates identity
                from custody.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Card 1: Bounded Financial Mandates */}
              <motion.article
                whileHover={{ y: -3 }}
                transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                className="lg:col-span-5 bg-[#FFFFFF] border border-[#E2DFD7] p-7 flex flex-col justify-between gap-6 rounded-[2px]"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="w-10 h-10 bg-[#0D3B2E] text-[#D4F857] flex items-center justify-center rounded-[2px]">
                      <SlidersHorizontal className="w-5 h-5" />
                    </span>
                    <span className="font-mono text-[10px] uppercase tracking-widest text-[#56595C]">
                      01 · Custody Guardrails
                    </span>
                  </div>
                  <h3 className="font-display text-2xl font-semibold text-[#0E1012]">
                    Bounded Financial Mandates
                  </h3>
                  <p className="text-sm text-[#56595C] leading-relaxed">
                    Think of a mandate as an immutable corporate spending card for an AI bot. Lock
                    exact <strong className="text-[#0E1012]">per-payment caps</strong>,{' '}
                    <strong className="text-[#0E1012]">aggregate budgets</strong>,{' '}
                    <strong className="text-[#0E1012]">approved vendor allowlists</strong>,
                    expiration timestamps, and an instant owner kill-switch.
                  </p>
                </div>

                {/* Mini Swiss Budget Ruler Visual */}
                <div className="p-4 bg-[#F7F6F2] border border-[#E2DFD7] space-y-2 font-mono text-[11px]">
                  <div className="flex justify-between text-[#56595C]">
                    <span>MANDATE ALLOWANCE</span>
                    <span className="text-[#0D3B2E] font-semibold">15 / 100 tUSD8</span>
                  </div>
                  <div className="h-2.5 bg-[#EFECE4] border border-[#E2DFD7] relative overflow-hidden">
                    <div className="h-full w-[15%] bg-[#0D3B2E]" />
                    <div
                      className="absolute top-0 bottom-0 left-[25%] border-l-2 border-dashed border-[#C92A2A]"
                      title="Single-payment cap"
                    />
                  </div>
                  <div className="flex justify-between text-[10px] text-[#56595C]">
                    <span>Spent: 15.00</span>
                    <span className="text-[#C92A2A]">Max / tx: 25.00</span>
                    <span>Cap: 100.00</span>
                  </div>
                </div>
              </motion.article>

              {/* Card 2: Post-Quantum Agent Identity */}
              <motion.article
                whileHover={{ y: -3 }}
                transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                className="lg:col-span-3 bg-[#0B0D0E] text-[#F4F3EE] border border-[#23292B] bg-pqc-grid p-7 flex flex-col justify-between gap-6 rounded-[2px]"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="w-10 h-10 bg-[#121617] border border-[#23292B] text-[#D4F857] flex items-center justify-center rounded-[2px]">
                      <KeyRound className="w-5 h-5" />
                    </span>
                    <span className="font-mono text-[10px] uppercase tracking-widest text-[#D4F857]">
                      02 · FIPS 204
                    </span>
                  </div>
                  <h3 className="font-display text-2xl font-semibold text-[#F4F3EE]">
                    Post-Quantum Agent Identity
                  </h3>
                  <p className="text-sm text-[#98A09E] leading-relaxed">
                    Agents sign canonical payment instructions with real{' '}
                    <strong className="text-[#F4F3EE]">ML-DSA-65</strong> module-lattice
                    signatures, protecting autonomous payment intent against future quantum
                    forgery and harvest-now-decrypt-later threats.
                  </p>
                </div>

                <dl className="pt-4 border-t border-[#23292B] space-y-2 font-mono text-[11px]">
                  <div className="flex justify-between">
                    <dt className="text-[#98A09E]">Algorithm</dt>
                    <dd className="text-[#D4F857]">ML-DSA-65</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#98A09E]">Signature</dt>
                    <dd className="text-[#F4F3EE]">3,309 bytes</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#98A09E]">Key Auth</dt>
                    <dd className="text-[#F4F3EE]">Owner EIP-191</dd>
                  </div>
                </dl>
              </motion.article>

              {/* Card 3: Independent Smart Contract Enforcement */}
              <motion.article
                whileHover={{ y: -3 }}
                transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                className="lg:col-span-4 bg-[#FFFFFF] border border-[#E2DFD7] p-7 flex flex-col justify-between gap-6 rounded-[2px]"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="w-10 h-10 bg-[#EFECE4] border border-[#E2DFD7] text-[#0D3B2E] flex items-center justify-center rounded-[2px]">
                      <Lock className="w-5 h-5" />
                    </span>
                    <span className="font-mono text-[10px] uppercase tracking-widest text-[#56595C]">
                      03 · On-Chain Invariants
                    </span>
                  </div>
                  <h3 className="font-display text-2xl font-semibold text-[#0E1012]">
                    Independent Smart Contract Enforcement
                  </h3>
                  <p className="text-sm text-[#56595C] leading-relaxed">
                    Even if the off-chain verifier server were compromised,{' '}
                    <code>QrygentVault.sol</code> binds every execution to its on-chain{' '}
                    <code>agentId</code>, <code>mandateId</code>, and scoped{' '}
                    <code>verifierSigner</code>—independently enforcing allowlists, caps, budgets,
                    expiry, and replay nonces. The verifier can never withdraw funds or alter rules.
                  </p>
                </div>

                <div className="pt-4 border-t border-[#E2DFD7] flex flex-wrap gap-1.5 font-mono text-[10px]">
                  {[
                    'RecipientNotAllowed()',
                    'PaymentLimitExceeded()',
                    'BudgetExceeded()',
                    'NonceAlreadyUsed()',
                  ].map((err) => (
                    <span
                      key={err}
                      className="px-2 py-1 bg-[#F7F6F2] border border-[#E2DFD7] text-[#0E1012]"
                    >
                      {err}
                    </span>
                  ))}
                </div>
              </motion.article>
            </div>
          </div>
        </section>

        {/* Numbered Editorial Scrollytelling — "How Qrygent Works in 3 Steps" */}
        <section id="how-it-works" className="border-b border-[#E2DFD7] bg-[#FFFFFF]">
          <div className="max-w-[1360px] mx-auto px-4 sm:px-8 py-16 sm:py-24 space-y-12">
            <div className="space-y-2 max-w-2xl">
              <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#0D3B2E] font-semibold">
                Protocol Mechanics
              </div>
              <h2 className="font-display text-3xl sm:text-5xl font-semibold text-[#0E1012]">
                How Qrygent works in 3 steps.
              </h2>
            </div>

            <div className="divide-y divide-[#E2DFD7] border-y border-[#E2DFD7]">
              {THREE_STEPS.map((step) => (
                <div
                  key={step.num}
                  className="py-10 sm:py-12 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
                >
                  <div className="lg:col-span-2">
                    <span className="font-display text-6xl sm:text-7xl font-light text-[#0D3B2E]/30 leading-none select-none">
                      {step.num}
                    </span>
                  </div>
                  <div className="lg:col-span-4 space-y-1.5">
                    <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#0D3B2E] font-semibold">
                      {step.eyebrow}
                    </div>
                    <h3 className="font-display text-2xl sm:text-3xl font-semibold text-[#0E1012]">
                      {step.title}
                    </h3>
                  </div>
                  <div className="lg:col-span-6 space-y-3">
                    <p className="text-sm sm:text-base text-[#56595C] leading-relaxed">
                      {step.description}
                    </p>
                    <div className="inline-block px-3 py-1.5 bg-[#F7F6F2] border border-[#E2DFD7] font-mono text-[11px] text-[#0E1012]">
                      {step.meta}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Transparent "Hybrid Trust Architecture" Security Audit Plaque */}
        <section id="security-model" className="border-b border-[#E2DFD7] bg-[#F7F6F2]">
          <div className="max-w-[1360px] mx-auto px-4 sm:px-8 py-16 sm:py-24">
            <div className="bg-[#FFFFFF] border border-[#0E1012]/20 p-1.5 rounded-[2px]">
              <div className="border border-[#E2DFD7] p-7 sm:p-10 space-y-8">
                <div className="flex flex-wrap items-start justify-between gap-4 pb-6 border-b border-[#E2DFD7]">
                  <div className="space-y-2 max-w-2xl">
                    <div className="inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em] text-[#0D3B2E] font-semibold">
                      <ShieldCheck className="w-4 h-4" />
                      Institutional Security Disclosure · Hybrid Trust Architecture
                    </div>
                    <h2 className="font-display text-2xl sm:text-4xl font-semibold text-[#0E1012]">
                      Honest cryptography—zero overclaims.
                    </h2>
                  </div>
                  <span className="font-mono text-[10px] uppercase tracking-widest px-3 py-1.5 bg-[#F7F6F2] border border-[#E2DFD7] text-[#56595C]">
                    ARCHITECTURE · HYBRID PQC
                  </span>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 text-sm">
                  <div className="space-y-3">
                    <h3 className="font-mono text-xs uppercase tracking-wider font-semibold text-[#0E1012]">
                      1. Exact Verification Boundary
                    </h3>
                    <p className="text-[#56595C] leading-relaxed">
                      Because EVM bytecode does not natively include an affordable{' '}
                      <code>ML-DSA-65</code> precompile today, Qrygent executes a{' '}
                      <strong className="text-[#0E1012]">two-stage hybrid architecture</strong>:
                      off-chain <code>pqc-service</code> verifies the agent’s 3,309-byte{' '}
                      <code>ML-DSA-65</code> signature against the owner-authenticated key registry,
                      then issues a short-lived (≤ 120s) <code>ECDSA EIP-712</code> attestation
                      verified by <code>QrygentVault.sol</code>.
                    </p>
                  </div>

                  <div className="space-y-3">
                    <h3 className="font-mono text-xs uppercase tracking-wider font-semibold text-[#0E1012]">
                      2. Scoped Trust Assumption
                    </h3>
                    <p className="text-[#56595C] leading-relaxed">
                      This design is explicitly <strong className="text-[#0E1012]">not</strong>{' '}
                      native on-chain ML-DSA verification and not a claim of trustless end-to-end
                      quantum security. Instead, the verifier key is strictly bounded: it can only
                      attest to payments within owner-configured mandates, can{' '}
                      <strong className="text-[#0E1012]">never withdraw vault funds</strong>, and
                      can <strong className="text-[#0E1012]">never modify spending mandates</strong>
                      .
                    </p>
                  </div>
                </div>

                <div className="pt-6 border-t border-[#E2DFD7] flex flex-wrap items-center justify-between gap-4">
                  <span className="font-mono text-[11px] text-[#56595C]">
                    Deployed on QDay Aevum Testnet (`44005`) · QrygentVault{' '}
                    <code className="text-[#0E1012]">0x22e3…1656</code>
                  </span>
                  <Link
                    to="/app"
                    className="group inline-flex items-center gap-2 px-5 py-2.5 bg-[#0D3B2E] text-[#D4F857] hover:bg-[#0A2E24] font-mono text-xs font-semibold uppercase tracking-wider transition-colors rounded-[2px]"
                  >
                    <span>Inspect Live Vault &amp; Run Real Tests</span>
                    <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Architectural Footer */}
      <footer className="bg-[#0B0D0E] text-[#F4F3EE] border-t border-[#23292B]">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-8 py-12 grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
          <div className="md:col-span-5 space-y-3">
            <QrygentMark dark />
            <p className="text-xs text-[#98A09E] max-w-sm leading-relaxed">
              Post-quantum authorization infrastructure for autonomous payments. Testnet assets (
              <code>tQDAY</code>, <code>tUSD8</code>) carry zero real-world financial value.
            </p>
          </div>

          <div className="md:col-span-3 space-y-2.5 font-mono text-xs">
            <div className="text-[10px] uppercase tracking-widest text-[#D4F857]">Application</div>
            <ul className="space-y-2 text-[#98A09E]">
              <li>
                <Link to="/app" className="hover:text-[#F4F3EE] transition-colors">
                  Command Overview
                </Link>
              </li>
              <li>
                <Link to="/app/vault" className="hover:text-[#F4F3EE] transition-colors">
                  Vault &amp; Spending Rules
                </Link>
              </li>
              <li>
                <Link to="/app/agents" className="hover:text-[#F4F3EE] transition-colors">
                  Agent ID Cards (ML-DSA-65)
                </Link>
              </li>
              <li>
                <Link to="/app/payments" className="hover:text-[#F4F3EE] transition-colors">
                  Payment Inspector
                </Link>
              </li>
            </ul>
          </div>

          <div className="md:col-span-4 space-y-2.5 font-mono text-xs">
            <div className="text-[10px] uppercase tracking-widest text-[#D4F857]">
              QDay Aevum Resources
            </div>
            <ul className="space-y-2 text-[#98A09E]">
              <li>
                <a
                  href="https://faucet.qday.info/en"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 hover:text-[#F4F3EE] transition-colors"
                >
                  QDay Aevum Faucet (tQDAY / tUSD8)
                  <ExternalLink className="w-3 h-3" />
                </a>
              </li>
              <li>
                <a
                  href="https://explorer-test.qday.info"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 hover:text-[#F4F3EE] transition-colors"
                >
                  QDay Aevum Block Explorer
                  <ExternalLink className="w-3 h-3" />
                </a>
              </li>
              <li>
                <a
                  href="https://github.com/Qrygent/Qrygent"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 hover:text-[#F4F3EE] transition-colors"
                >
                  GitHub Documentation &amp; Audits
                  <ExternalLink className="w-3 h-3" />
                </a>
              </li>
            </ul>
          </div>
        </div>
      </footer>
    </div>
  );
}


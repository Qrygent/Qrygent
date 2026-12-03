import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  KeyRound,
  ShieldCheck,
  Vault,
  X,
} from 'lucide-react';

interface TourSlide {
  step: string;
  eyebrow: string;
  title: string;
  description: string;
  bullets: string[];
  ctaLabel: string;
  ctaTo: string;
  icon: typeof Vault;
}

const TOUR_SLIDES: TourSlide[] = [
  {
    step: '01 / 04',
    eyebrow: 'Separate Custody From Automation',
    title: 'Your Vault Safe vs. Your Personal Wallet',
    description:
      'Qrygent reads two real balances on QDay Aevum Testnet: tokens held in your connected MetaMask wallet and tokens deposited inside the QrygentVault smart contract for agent payouts.',
    bullets: [
      'Your master wallet stays self-custodial—AI agents never touch its private key.',
      'Only the vault contract owner can deposit, withdraw, or modify spending rules.',
      'All balances and transaction proofs link directly to QDay Block Explorer.',
    ],
    ctaLabel: 'Open Vault & Spending Rules',
    ctaTo: '/app/vault',
    icon: Vault,
  },
  {
    step: '02 / 04',
    eyebrow: 'Post-Quantum Agent Identity',
    title: 'Issue Each AI Agent an ML-DSA-65 ID Card',
    description:
      'Instead of giving an agent an EVM private key, register a NIST FIPS 204 ML-DSA-65 public key authorized with one free signature from your wallet.',
    bullets: [
      'Create a real ML-DSA-65 session key directly in the browser or import a CLI key.',
      'Rotate or revoke any compromised agent key immediately from Agent ID Cards.',
      'Every registered key is anchored by its deterministic SHA-256 fingerprint.',
    ],
    ctaLabel: 'Go to Agent ID Cards',
    ctaTo: '/app/agents',
    icon: KeyRound,
  },
  {
    step: '03 / 04',
    eyebrow: 'Hard Financial Guardrails',
    title: 'Define Strict On-Chain Spending Mandates',
    description:
      'Spending rules work like a programmable corporate card enforced by Solidity—bounding every autonomous transfer before tokens can leave the vault.',
    bullets: [
      'Approved recipient allowlist blocks prompt-injected destination swaps.',
      'Per-payment cap & aggregate budget stop runaway loops automatically.',
      'Expiry timestamps and instant on-chain revocation enforce hard cutoffs.',
    ],
    ctaLabel: 'Configure Spending Rules',
    ctaTo: '/app/mandates',
    icon: ShieldCheck,
  },
  {
    step: '04 / 04',
    eyebrow: 'Two-Layer Verification',
    title: 'Verify Post-Quantum Signatures & Settle Live',
    description:
      'In Payment Inspector, sign real ML-DSA-65 payment envelopes, test tamper/replay defenses fail-closed, and execute verified transfers on QrygentVault.',
    bullets: [
      'Layer 1 verifies the 3,309-byte ML-DSA-65 signature and issues a 120s EIP-712 pass.',
      'Layer 2 independently checks every mandate rule on-chain before transfer.',
      'Every block or revert is translated into plain English with expandable hex proof.',
    ],
    ctaLabel: 'Open Payment Inspector',
    ctaTo: '/app/payments',
    icon: Activity,
  },
];

export function GuidedIntroModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(0);

  if (!open) return null;

  const slide = TOUR_SLIDES[index] ?? TOUR_SLIDES[0]!;
  const Icon = slide.icon;
  const isFirst = index === 0;
  const isLast = index === TOUR_SLIDES.length - 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Qrygent Vault Guided Tour"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B0D0E]/70 backdrop-blur-sm"
    >
      <div className="w-full max-w-xl bg-[#FFFFFF] border border-[#E2DFD7] rounded-[2px] shadow-2xl overflow-hidden">
        {/* Top Instrument Bar */}
        <div className="px-6 py-4 bg-[#0B0D0E] text-[#F4F3EE] border-b border-[#23292B] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 font-mono text-[11px] uppercase tracking-widest text-[#D4F857]">
            <Icon className="w-4 h-4" />
            <span>Quick Guide · {slide.step}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close guided tour"
            className="text-[#98A09E] hover:text-[#F4F3EE] p-1 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Slide Content */}
        <div className="p-6 sm:p-7 space-y-5">
          <div className="space-y-1.5">
            <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#0D3B2E] font-semibold">
              {slide.eyebrow}
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#0E1012]">
              {slide.title}
            </h2>
            <p className="text-sm text-[#56595C] leading-relaxed">{slide.description}</p>
          </div>

          <ul className="space-y-2.5 bg-[#F7F6F2] border border-[#E2DFD7] p-4 text-xs text-[#0E1012]">
            {slide.bullets.map((bullet) => (
              <li key={bullet} className="flex items-start gap-2.5 leading-relaxed">
                <span
                  className="w-1.5 h-1.5 rounded-full bg-[#0D3B2E] shrink-0 mt-1.5"
                  aria-hidden="true"
                />
                <span>{bullet}</span>
              </li>
            ))}
          </ul>

          {/* Progress Dots */}
          <div className="flex items-center gap-1.5">
            {TOUR_SLIDES.map((s, idx) => (
              <button
                key={s.step}
                type="button"
                aria-label={`Go to step ${idx + 1}`}
                onClick={() => setIndex(idx)}
                className={`h-1.5 transition-all cursor-pointer rounded-full ${
                  idx === index ? 'w-8 bg-[#0D3B2E]' : 'w-2.5 bg-[#E2DFD7] hover:bg-[#56595C]'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Footer Controls */}
        <div className="px-6 py-4 bg-[#F7F6F2] border-t border-[#E2DFD7] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isFirst}
              onClick={() => setIndex((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1 px-3 py-2 border border-[#E2DFD7] bg-white text-xs font-mono uppercase tracking-wider text-[#0E1012] disabled:opacity-40 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>
            <Link
              to={slide.ctaTo}
              onClick={onClose}
              className="font-mono text-[11px] uppercase tracking-wider text-[#0D3B2E] hover:underline px-2"
            >
              {slide.ctaLabel} →
            </Link>
          </div>

          {isLast ? (
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-[#0D3B2E] text-[#D4F857] hover:bg-[#0A2E24] font-mono text-xs font-semibold uppercase tracking-wider cursor-pointer rounded-[2px]"
            >
              Start Using Vault
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setIndex((i) => Math.min(TOUR_SLIDES.length - 1, i + 1))}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0D3B2E] text-[#D4F857] hover:bg-[#0A2E24] font-mono text-xs font-semibold uppercase tracking-wider cursor-pointer rounded-[2px]"
            >
              Next
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

import type { HTMLAttributes, ReactNode } from 'react';
import { AlertTriangle, ShieldAlert, Unplug } from 'lucide-react';

export type BadgeTone = 'pqc' | 'bridge' | 'vault' | 'error' | 'warning' | 'neutral';

const TONE_CLASSES: Record<BadgeTone, string> = {
  pqc: 'bg-[#0B0D0E] text-[#D4F857] border-[#23292B]',
  bridge: 'bg-[#0D3B2E] text-[#D4F857] border-[#0D3B2E]',
  vault: 'bg-[#0D3B2E]/10 text-[#0D3B2E] border-[#0D3B2E]/25',
  error: 'bg-[#C92A2A]/10 text-[#C92A2A] border-[#C92A2A]/30',
  warning: 'bg-[#B45309]/10 text-[#B45309] border-[#B45309]/30',
  neutral: 'bg-[#EFECE4] text-[#56595C] border-[#E2DFD7]',
};

export function ZoneBadge({
  children,
  tone = 'neutral',
  className = '',
}: {
  children: ReactNode;
  tone?: BadgeTone;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-mono text-[10px] font-medium uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${TONE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function TestnetAssetBadge({ dark = false }: { dark?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-widest px-2.5 py-1 border ${dark
          ? 'border-[#D4F857]/35 bg-[#D4F857]/10 text-[#D4F857]'
          : 'border-[#E2DFD7] bg-[#EFECE4] text-[#0E1012]'
        }`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${dark ? 'bg-[#D4F857]' : 'bg-[#0D3B2E]'}`}
        aria-hidden="true"
      />
      Testnet Only · No Real Value
    </span>
  );
}

export function SectionHeader({
  index,
  eyebrow,
  title,
  description,
  actions,
}: {
  index: string;
  eyebrow: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#E2DFD7] pb-6">
      <div className="space-y-1.5 max-w-2xl">
        <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-[#56595C]">
          <span className="text-[#0D3B2E] font-semibold">{index}</span>
          <span aria-hidden="true">/</span>
          <span>{eyebrow}</span>
        </div>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#0E1012]">
          {title}
        </h1>
        {description ? (
          <p className="text-sm text-[#56595C] leading-relaxed">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2.5">{actions}</div> : null}
    </header>
  );
}

export function LedgerCard({
  children,
  className = '',
  ...rest
}: HTMLAttributes<HTMLDivElement> & {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div {...rest} className={`bg-[#FFFFFF] border border-[#E2DFD7] rounded-[2px] ${className}`}>
      {children}
    </div>
  );
}

export function PqcDarkCard({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`bg-[#0B0D0E] text-[#F4F3EE] border border-[#23292B] rounded-[2px] bg-pqc-grid ${className}`}
    >
      {children}
    </div>
  );
}

export function UnavailableIntegrationCard({
  title,
  reason,
  missing,
  compact = false,
}: {
  title: string;
  reason: string;
  missing: string[];
  owner?: string;
  compact?: boolean;
}) {
  return (
    <div
      role="status"
      className={`border border-[#E2DFD7] bg-[#EFECE4]/70 rounded-[2px] ${compact ? 'p-4' : 'p-6'
        }`}
    >
      <div className="flex items-start gap-3">
        <div className="w-8 h-8 shrink-0 bg-[#0D3B2E] text-[#D4F857] flex items-center justify-center rounded-[2px] mt-0.5">
          <Unplug className="w-4 h-4" aria-hidden="true" />
        </div>
        <div className="space-y-2.5 min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#0E1012]">{title}</h3>
            <ZoneBadge tone="warning">Setup Required</ZoneBadge>
          </div>
          <p className="text-xs text-[#56595C] leading-relaxed">{reason}</p>
          {missing.length > 0 ? (
            <div className="space-y-1">
              <div className="font-mono text-[10px] uppercase tracking-wider text-[#56595C]">
                Required Configuration
              </div>
              <ul className="space-y-1">
                {missing.map((item) => (
                  <li
                    key={item}
                    className="font-mono text-[11px] text-[#0E1012] flex items-center gap-2"
                  >
                    <span className="w-1.5 h-1.5 bg-[#B45309] shrink-0" aria-hidden="true" />
                    <span className="break-all">{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="pt-1 border-t border-[#E2DFD7] font-mono text-[10px] text-[#56595C]">
            Verify network and service settings in{' '}
            <span className="text-[#0E1012] font-medium">System Diagnostics</span>.
          </div>
        </div>
      </div>
    </div>
  );
}

export function ErrorAlert({
  title,
  message,
  code,
}: {
  title: string;
  message: string;
  code?: string;
}) {
  return (
    <div
      role="alert"
      className="border border-[#C92A2A]/35 bg-[#C92A2A]/[0.05] p-4 rounded-[2px] flex items-start gap-3"
    >
      <ShieldAlert className="w-4 h-4 text-[#C92A2A] shrink-0 mt-0.5" aria-hidden="true" />
      <div className="space-y-1 min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-[#C92A2A]">{title}</span>
          {code ? <ZoneBadge tone="error">{code}</ZoneBadge> : null}
        </div>
        <p className="text-xs text-[#0E1012] leading-relaxed">{message}</p>
      </div>
    </div>
  );
}

export function TrustModelNotice({ dark = false }: { dark?: boolean }) {
  return (
    <div
      className={`p-4 border rounded-[2px] flex items-start gap-3 text-xs leading-relaxed ${dark
          ? 'bg-[#121617] border-[#23292B] text-[#98A09E]'
          : 'bg-[#FFFFFF] border-[#E2DFD7] text-[#56595C]'
        }`}
    >
      <AlertTriangle
        className={`w-4 h-4 shrink-0 mt-0.5 ${dark ? 'text-[#D4F857]' : 'text-[#0D3B2E]'}`}
        aria-hidden="true"
      />
      <div>
        <span className={`font-semibold ${dark ? 'text-[#F4F3EE]' : 'text-[#0E1012]'}`}>
          Hybrid Trust Disclosure:
        </span>{' '}
        Qrygent verifies agent{' '}
        <strong className={dark ? 'text-[#F4F3EE]' : 'text-[#0E1012]'}>ML-DSA-65</strong> signatures
        off-chain in the verification service and bridges them via a short-lived{' '}
        <strong className={dark ? 'text-[#F4F3EE]' : 'text-[#0E1012]'}>ECDSA EIP-712</strong>{' '}
        attestation. <code>QrygentVault.sol</code> independently enforces all financial mandates
        on-chain. The verifier key is a scoped trust assumption—not native on-chain ML-DSA
        verification.
      </div>
    </div>
  );
}

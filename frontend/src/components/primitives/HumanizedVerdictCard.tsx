import { useState } from 'react';
import { ChevronDown, ChevronUp, ShieldAlert } from 'lucide-react';
import { humanizeError, type EnforcementSource } from '../../utils/humanizeErrors';
import { ZoneBadge } from './AtelierPrimitives';

export function HumanizedVerdictCard({
  error,
  code,
  layer,
  extraHexProof,
}: {
  error: string | Error;
  code?: string;
  layer?: EnforcementSource;
  extraHexProof?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const verdict = humanizeError(
    typeof error === 'string' && code ? { code, message: error } : error,
    layer,
  );

  const layerLabel =
    verdict.layer === 'PQC_VERIFIER'
      ? 'Layer 1 · Off-Chain ML-DSA-65 Verifier'
      : verdict.layer === 'SMART_CONTRACT'
        ? 'Layer 2 · QrygentVault Smart Contract'
        : verdict.layer === 'WALLET'
          ? 'Wallet Confirmation'
          : 'Client Validation';

  return (
    <div
      role="alert"
      className="border border-[#C92A2A]/35 bg-[#C92A2A]/[0.045] rounded-[2px] overflow-hidden"
    >
      <div className="p-4 space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2.5 min-w-0">
            <ShieldAlert className="w-4 h-4 text-[#C92A2A] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <div className="font-mono text-[10px] uppercase tracking-wider text-[#56595C]">
                {layerLabel}
              </div>
              <div className="text-sm font-semibold text-[#C92A2A]">{verdict.title}</div>
            </div>
          </div>
          <ZoneBadge tone="error">{verdict.code}</ZoneBadge>
        </div>

        <p className="text-xs text-[#0E1012] leading-relaxed pl-6">{verdict.plainEnglish}</p>
        <p className="text-[11px] text-[#56595C] leading-relaxed pl-6">
          <strong className="text-[#0E1012]">Next step:</strong> {verdict.suggestedAction}
        </p>

        <div className="pl-6 pt-1">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-[#0D3B2E] hover:underline cursor-pointer"
          >
            {expanded ? 'Hide Raw Cryptographic Proof & Hex' : 'Inspect Raw Cryptographic Proof & Hex'}
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {expanded ? (
        <div className="bg-[#0B0D0E] text-[#F4F3EE] border-t border-[#23292B] p-4 space-y-2 font-mono text-[11px]">
          <div className="text-[10px] uppercase tracking-widest text-[#D4F857]">
            Raw Selector / Error Payload
          </div>
          <pre className="whitespace-pre-wrap break-all text-[#98A09E] leading-relaxed max-h-48 overflow-auto">
            {verdict.rawDetails}
          </pre>
          {extraHexProof ? (
            <>
              <div className="text-[10px] uppercase tracking-widest text-[#D4F857] pt-2 border-t border-[#23292B]">
                Envelope / Proof Hex
              </div>
              <pre className="whitespace-pre-wrap break-all text-[#98A09E] leading-relaxed max-h-48 overflow-auto">
                {extraHexProof}
              </pre>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}


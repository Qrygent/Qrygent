export function QrygentMark({
  dark = false,
  compact = false,
}: {
  dark?: boolean;
  compact?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <img
        src="/qrygent-logo.png"
        alt="Qrygent logo"
        width={32}
        height={32}
        decoding="async"
        className={`w-8 h-8 shrink-0 rounded-[4px] object-cover border ${
          dark ? 'border-[#23292B]' : 'border-[#0D3B2E]/25'
        }`}
      />

      {!compact ? (
        <span className="flex flex-col leading-none">
          <span
            className={`font-display text-lg font-bold tracking-tight ${
              dark ? 'text-[#F4F3EE]' : 'text-[#0E1012]'
            }`}
          >
            Qrygent
          </span>
          <span
            className={`font-mono text-[9px] uppercase tracking-[0.18em] mt-0.5 ${
              dark ? 'text-[#98A09E]' : 'text-[#56595C]'
            }`}
          >
            PQC Vault
          </span>
        </span>
      ) : null}
    </span>
  );
}

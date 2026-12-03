export function QrygentMark({
  dark = false,
  compact = false,
}: {
  dark?: boolean;
  compact?: boolean;
}) {
  const strokePrimary = dark ? '#F4F3EE' : '#0E1012';
  const fillAccent = dark ? '#D4F857' : '#0D3B2E';
  const fillCore = dark ? '#0B0D0E' : '#D4F857';

  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <svg
        width="30"
        height="30"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        {/* Outer precision banknote octagon frame */}
        <polygon
          points="10,2 22,2 30,10 30,22 22,30 10,30 2,22 2,10"
          stroke={strokePrimary}
          strokeWidth="1.5"
          fill="none"
        />
        {/* Inner rotated lattice square */}
        <rect
          x="7.5"
          y="7.5"
          width="17"
          height="17"
          rx="1.5"
          stroke={strokePrimary}
          strokeOpacity="0.4"
          strokeWidth="1"
          fill="none"
        />
        {/* Core vault seal */}
        <circle cx="15.5" cy="15.5" r="5.5" fill={fillAccent} />
        <circle cx="15.5" cy="15.5" r="2" fill={fillCore} />
        {/* Signature Q diagonal tail / cryptographic key notch */}
        <path
          d="M19 19L25.5 25.5"
          stroke={dark ? '#D4F857' : '#0D3B2E'}
          strokeWidth="2.4"
          strokeLinecap="square"
        />
      </svg>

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


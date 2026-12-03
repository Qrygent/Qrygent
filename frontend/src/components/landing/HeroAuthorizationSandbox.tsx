import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowUpRight, CheckCircle2, ShieldAlert, Sparkles } from 'lucide-react';

type ScenarioId = 'approved' | 'injection' | 'overbudget';

interface WalkthroughScenario {
  id: ScenarioId;
  shortLabel: string;
  title: string;
  amount: string;
  recipientLabel: string;
  recipientAddress: string;
  mandateRule: string;
  mldsaLatency: string;
  eip712Status: string;
  contractVerdict: string;
  selector: string;
  outcome: 'settled' | 'blocked';
  stopNodeIndex: 2 | 3; // 0=Agent, 1=Verifier, 2=Vault, 3=Merchant
  explanation: string;
}

const SCENARIOS: WalkthroughScenario[] = [
  {
    id: 'approved',
    shortLabel: 'A · Valid Invoice',
    title: 'Approved Cloud API Invoice',
    amount: '15.00 tUSD8',
    recipientLabel: 'Allowlisted Cloud Vendor',
    recipientAddress: '0x9a4F…7b21',
    mandateRule: 'Cap 25.00 tUSD8 / tx · 100.00 budget · Allowlist match',
    mldsaLatency: '1.2 ms',
    eip712Status: 'Attested (120s TTL)',
    contractVerdict: 'SETTLED ON-CHAIN',
    selector: 'PaymentExecuted(mandateId, 15.00 tUSD8)',
    outcome: 'settled',
    stopNodeIndex: 3,
    explanation:
      'Agent signs canonical request with ML-DSA-65 (3,309 B). PQC Verifier validates key & nonce, issues short-lived EIP-712 pass, and QrygentVault verifies vendor allowlist + cap before transferring 15.00 tUSD8.',
  },
  {
    id: 'injection',
    shortLabel: 'B · Prompt Injection',
    title: 'Prompt-Injection Recipient Swap',
    amount: '15.00 tUSD8',
    recipientLabel: 'Rogue Attacker Address',
    recipientAddress: '0xUnapproved…dEAd',
    mandateRule: 'Destination missing from _allowedRecipients[mandateId]',
    mldsaLatency: '1.2 ms',
    eip712Status: 'Blocked / Reverted',
    contractVerdict: 'BLOCKED ON-CHAIN',
    selector: 'revert RecipientNotAllowed()',
    outcome: 'blocked',
    stopNodeIndex: 2,
    explanation:
      'Even if a prompt injection tricks the AI agent into signing a transfer to an attacker address, QrygentVault independently checks its on-chain allowlist and reverts with RecipientNotAllowed() before a single token moves.',
  },
  {
    id: 'overbudget',
    shortLabel: 'C · Over-Budget Loop',
    title: 'Runaway Loop Exceeds Cap',
    amount: '250.00 tUSD8',
    recipientLabel: 'Allowlisted Cloud Vendor',
    recipientAddress: '0x9a4F…7b21',
    mandateRule: '250.00 tUSD8 exceeds 25.00 tUSD8 maxPerPayment cap',
    mldsaLatency: '1.2 ms',
    eip712Status: 'Blocked / Reverted',
    contractVerdict: 'BLOCKED ON-CHAIN',
    selector: 'revert PaymentLimitExceeded()',
    outcome: 'blocked',
    stopNodeIndex: 2,
    explanation:
      'When a buggy agent loop tries to spend 10× its single-payment cap, QrygentVault enforces maxPerPayment on-chain and reverts atomically with PaymentLimitExceeded(). Your vault liquidity stays untouched.',
  },
];

const PIPELINE_NODES = [
  { x: 48, label: 'AI Agent', sub: 'ML-DSA-65' },
  { x: 168, label: 'PQC Verifier', sub: 'EIP-712 Pass' },
  { x: 288, label: 'QrygentVault', sub: 'Mandate Rules' },
  { x: 408, label: 'Merchant', sub: 'Settlement' },
] as const;

export function HeroAuthorizationSandbox() {
  const [activeId, setActiveId] = useState<ScenarioId>('approved');
  const scenario = SCENARIOS.find((s) => s.id === activeId) ?? SCENARIOS[0]!;
  const isSettled = scenario.outcome === 'settled';
  const targetX = PIPELINE_NODES[scenario.stopNodeIndex].x;

  return (
    <div
      id="sandbox"
      className="bg-[#0B0D0E] text-[#F4F3EE] border border-[#23292B] rounded-[2px] bg-pqc-grid shadow-[0_24px_60px_-24px_rgba(11,13,14,0.45)] overflow-hidden"
    >
      {/* Top Instrument Header */}
      <div className="px-5 py-3.5 border-b border-[#23292B] bg-[#101415]/90 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[#D4F857]">
          <span className="w-2 h-2 rounded-full bg-[#D4F857] animate-pulse" aria-hidden="true" />
          Interactive Protocol Walkthrough
        </div>
        <span className="font-mono text-[10px] text-[#98A09E]">
          No Wallet Required · Chain 44005 Spec
        </span>
      </div>

      <div className="p-5 sm:p-6 space-y-5">
        {/* Scenario Switcher */}
        <div
          role="tablist"
          aria-label="Interactive authorization scenarios"
          className="grid grid-cols-1 sm:grid-cols-3 gap-2"
        >
          {SCENARIOS.map((item) => {
            const active = item.id === activeId;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveId(item.id)}
                className={`px-3 py-2.5 text-left border transition-colors cursor-pointer rounded-[2px] ${
                  active
                    ? item.outcome === 'settled'
                      ? 'bg-[#0D3B2E] border-[#D4F857] text-[#F4F3EE]'
                      : 'bg-[#C92A2A]/15 border-[#C92A2A] text-[#F4F3EE]'
                    : 'bg-[#121617] border-[#23292B] text-[#98A09E] hover:border-[#3A4346] hover:text-[#F4F3EE]'
                }`}
              >
                <div className="font-mono text-[10px] uppercase tracking-wider flex items-center justify-between gap-1">
                  <span>{item.shortLabel}</span>
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      item.outcome === 'settled' ? 'bg-[#D4F857]' : 'bg-[#C92A2A]'
                    }`}
                  />
                </div>
                <div className="text-[11px] font-medium mt-1 truncate">{item.amount}</div>
              </button>
            );
          })}
        </div>

        {/* Animated SVG Authorization Flow Pipeline */}
        <div className="p-4 bg-[#101415] border border-[#23292B] rounded-[2px]">
          <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[#98A09E] mb-3">
            <span>Authorization Flow Telemetry</span>
            <span className={isSettled ? 'text-[#D4F857]' : 'text-[#FF6B6B]'}>
              {isSettled ? '4/4 Stages Cleared' : 'Halted at Stage 3 · Smart Contract'}
            </span>
          </div>

          <svg
            viewBox="0 0 456 96"
            className="w-full h-auto overflow-visible"
            role="img"
            aria-label={`Authorization pipeline diagram for ${scenario.title}`}
          >
            {/* Base track line */}
            <line
              x1={PIPELINE_NODES[0].x}
              y1="34"
              x2={PIPELINE_NODES[3].x}
              y2="34"
              stroke="#23292B"
              strokeWidth="2"
              strokeDasharray="4 4"
            />

            {/* Animated active trace line */}
            <motion.line
              key={`line-${scenario.id}`}
              x1={PIPELINE_NODES[0].x}
              y1="34"
              x2={targetX}
              y2="34"
              stroke={isSettled ? '#D4F857' : '#C92A2A'}
              strokeWidth="2.5"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
            />

            {/* Animated payment packet dot */}
            <motion.circle
              key={`packet-${scenario.id}`}
              cy="34"
              r="4.5"
              fill={isSettled ? '#D4F857' : '#FF6B6B'}
              initial={{ cx: PIPELINE_NODES[0].x, opacity: 1 }}
              animate={{ cx: targetX, opacity: 1 }}
              transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
            />

            {/* 4 Precision Pipeline Nodes */}
            {PIPELINE_NODES.map((node, idx) => {
              const reached = idx <= scenario.stopNodeIndex;
              const isBlockedHere = !isSettled && idx === scenario.stopNodeIndex;
              const stroke = isBlockedHere
                ? '#C92A2A'
                : reached
                  ? '#D4F857'
                  : '#343C3F';
              const fill = isBlockedHere
                ? '#2B1113'
                : reached
                  ? '#0D3B2E'
                  : '#121617';

              return (
                <g key={node.label}>
                  <circle
                    cx={node.x}
                    cy="34"
                    r="14"
                    fill={fill}
                    stroke={stroke}
                    strokeWidth="1.75"
                  />
                  <text
                    x={node.x}
                    y="38"
                    textAnchor="middle"
                    fill={isBlockedHere ? '#FF6B6B' : reached ? '#D4F857' : '#6F7775'}
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight="600"
                  >
                    {isBlockedHere ? '✕' : reached ? '✓' : `0${idx + 1}`}
                  </text>
                  <text
                    x={node.x}
                    y="66"
                    textAnchor="middle"
                    fill={reached ? '#F4F3EE' : '#6F7775'}
                    fontSize="10"
                    fontFamily="Plus Jakarta Sans, sans-serif"
                    fontWeight="600"
                  >
                    {node.label}
                  </text>
                  <text
                    x={node.x}
                    y="81"
                    textAnchor="middle"
                    fill="#98A09E"
                    fontSize="8.5"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {node.sub}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Request Payload & Live Verdict Card */}
        <motion.div
          key={scenario.id}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="space-y-4"
        >
          <div className="grid grid-cols-2 gap-3 font-mono text-xs">
            <div className="p-3 bg-[#121617] border border-[#23292B]">
              <div className="text-[10px] uppercase text-[#98A09E]">Requested Transfer</div>
              <div className="text-base font-semibold text-[#F4F3EE] mt-1 tabular-nums">
                {scenario.amount}
              </div>
              <div className="text-[10px] text-[#98A09E] mt-0.5 truncate">
                To: {scenario.recipientAddress}
              </div>
            </div>
            <div className="p-3 bg-[#121617] border border-[#23292B]">
              <div className="text-[10px] uppercase text-[#98A09E]">PQC &amp; Attestation</div>
              <div className="text-base font-semibold text-[#D4F857] mt-1 tabular-nums">
                {scenario.mldsaLatency}{' '}
                <span className="text-[10px] font-normal text-[#98A09E]">ML-DSA-65</span>
              </div>
              <div className="text-[10px] text-[#98A09E] mt-0.5 truncate">
                {scenario.eip712Status}
              </div>
            </div>
          </div>

          {/* Verdict Plaque */}
          <div
            className={`p-4 border rounded-[2px] space-y-2 ${
              isSettled
                ? 'bg-[#0D3B2E]/45 border-[#D4F857]/45'
                : 'bg-[#C92A2A]/12 border-[#C92A2A]/55'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                className={`flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-wider ${
                  isSettled ? 'text-[#D4F857]' : 'text-[#FF8787]'
                }`}
              >
                {isSettled ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                )}
                <span>{scenario.contractVerdict}</span>
              </div>
              <code className="font-mono text-[10px] px-2 py-0.5 bg-[#0B0D0E] border border-[#23292B] text-[#F4F3EE]">
                {scenario.selector}
              </code>
            </div>
            <p className="text-xs text-[#D8DDD9] leading-relaxed">{scenario.explanation}</p>
          </div>
        </motion.div>

        {/* Footer Bridge into Real Live App */}
        <div className="pt-3 border-t border-[#23292B] flex flex-wrap items-center justify-between gap-3 text-[11px]">
          <span className="text-[#98A09E] flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#D4F857] shrink-0" />
            Interactive protocol preview — open the Live Vault to run real ML-DSA-65 on QDay Aevum.
          </span>
          <Link
            to="/app/payments"
            className="inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-wider text-[#D4F857] hover:underline shrink-0"
          >
            Run Real Crypto in App
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}


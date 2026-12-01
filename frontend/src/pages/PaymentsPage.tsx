import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Hex } from 'viem';
import { usePublicClient, useWriteContract } from 'wagmi';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileCode2,
  RefreshCw,
  Send,
  ShieldAlert,
  Terminal,
  Zap,
} from 'lucide-react';
import { buildExplorerTxUrl } from '../config/chain';
import { envConfig } from '../config/env';
import type { CanonicalPaymentRequest, VerificationSuccessResponse } from '../domain/types';
import { formatBaseUnits, formatUtcTimestamp, truncateHex } from '../domain/units';
import {
  useMandates,
  usePayments,
  useVaultSummary,
  useVerifierHealth,
  useVerifyPayment,
  useWalletNetwork,
} from '../hooks/useQrygentData';
import {
  QRYGENT_VAULT_ABI,
  VAULT_CONTRACT_INTEGRATION,
} from '../services/contracts/vaultInterface';
import { paymentVerificationEnvelopeSchema } from '../services/pqcVerifier/schemas';
import {
  DualStageAuthPipeline,
  IDLE_PIPELINE_STATE,
  type AuthorizationPipelineState,
} from '../components/pqc/DualStageAuthPipeline';
import {
  ErrorAlert,
  LedgerCard,
  PqcDarkCard,
  SectionHeader,
  UnavailableIntegrationCard,
  ZoneBadge,
} from '../components/primitives/AtelierPrimitives';

const ENVELOPE_PLACEHOLDER = `{
  "protocolVersion": "1",
  "request": {
    "chainId": "44005",
    "vault": "0x22e3cf5439069d808db3fbda773a42afdc641656",
    "agentId": "0x...",
    "keyId": "0x...",
    "mandateId": "0x...",
    "token": "0x...",
    "recipient": "0x...",
    "amount": "1000000",
    "nonce": "0x...",
    "deadline": 1796000000
  },
  "signature": "0x-encoded-ML-DSA-65-signature-from-agent-cli"
}`;

export function PaymentsPage() {
  const qc = useQueryClient();
  const wallet = useWalletNetwork();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();
  const paymentsQuery = usePayments();
  const mandatesQuery = useMandates();
  const vaultQuery = useVaultSummary();
  const healthQuery = useVerifierHealth();
  const verifyMutation = useVerifyPayment();

  const [cliMode, setCliMode] = useState<'valid' | 'tamper-amount' | 'corrupt-sig'>('valid');
  const [selectedMandateId, setSelectedMandateId] = useState<string>('');
  const [copiedCli, setCopiedCli] = useState(false);

  const [envelopeText, setEnvelopeText] = useState('');
  const [parseError, setParseError] = useState<string | null>(null);
  const [verifiedRequest, setVerifiedRequest] = useState<CanonicalPaymentRequest | null>(null);
  const [verifiedReceipt, setVerifiedReceipt] = useState<VerificationSuccessResponse | null>(null);
  const [rejection, setRejection] = useState<{
    code: string;
    message: string;
    integrityStatus?: 'tampered_or_invalid' | 'unchecked';
  } | null>(null);
  const [serviceError, setServiceError] = useState<{ code?: string; message: string } | null>(null);
  const [isExecutingOnChain, setIsExecutingOnChain] = useState(false);
  const [onChainTxHash, setOnChainTxHash] = useState<Hex | null>(null);
  const [onChainError, setOnChainError] = useState<string | null>(null);
  const [pipelineState, setPipelineState] =
    useState<AuthorizationPipelineState>(IDLE_PIPELINE_STATE);

  const canExecuteOnChain = Boolean(
    wallet.isConnected &&
      wallet.isSupportedChain &&
      envConfig.capabilities.hasVaultConfig &&
      VAULT_CONTRACT_INTEGRATION.abiReady,
  );

  const handleSubmitVerification = async (e: FormEvent) => {
    e.preventDefault();
    setParseError(null);
    setVerifiedRequest(null);
    setVerifiedReceipt(null);
    setRejection(null);
    setServiceError(null);
    setOnChainTxHash(null);
    setOnChainError(null);

    if (!envelopeText.trim()) {
      setParseError('Paste a signed ML-DSA-65 payment envelope JSON produced by the agent signer.');
      return;
    }

    let rawJson: unknown;
    try {
      rawJson = JSON.parse(envelopeText);
    } catch {
      setParseError('Invalid JSON syntax. Verify the canonical payment envelope formatting.');
      return;
    }

    const parsed = paymentVerificationEnvelopeSchema.safeParse(rawJson);
    if (!parsed.success) {
      setParseError(
        parsed.error.issues
          .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`)
          .join(' · '),
      );
      setPipelineState({
        ...IDLE_PIPELINE_STATE,
        stage1Canonical: 'rejected',
        summaryNote: 'Malformed Request Envelope',
      });
      return;
    }

    setPipelineState({
      ...IDLE_PIPELINE_STATE,
      stage1Canonical: 'verified',
      stage2MldsaSign: 'verified',
      stage3VerifierSig: 'active',
      stage4FreshnessMandate: 'active',
      stage5Eip712Attestation: 'idle',
      summaryNote: 'Submitting to PQC Verifier…',
    });

    const result = await verifyMutation.mutateAsync(parsed.data);

    if (result.status === 'unconfigured') {
      setServiceError({
        code: 'VERIFIER_UNCONFIGURED',
        message: `${result.reason} Missing: ${result.missing.join(', ')}.`,
      });
      setPipelineState({
        ...IDLE_PIPELINE_STATE,
        stage1Canonical: 'verified',
        stage2MldsaSign: 'verified',
        stage3VerifierSig: 'unavailable',
        stage4FreshnessMandate: 'unavailable',
        stage5Eip712Attestation: 'unavailable',
        summaryNote: 'Verifier URL Not Configured',
      });
      return;
    }

    if (result.status === 'error') {
      setServiceError({ code: result.code, message: result.message });
      setPipelineState({
        ...IDLE_PIPELINE_STATE,
        stage1Canonical: 'verified',
        stage2MldsaSign: 'verified',
        stage3VerifierSig: 'rejected',
        stage4FreshnessMandate: 'unavailable',
        stage5Eip712Attestation: 'unavailable',
        summaryNote: result.code ?? 'Verifier Request Failed',
      });
      return;
    }

    if (result.data.status === 'rejected') {
      setRejection({
        code: result.data.code,
        message: result.data.message,
        integrityStatus: result.data.integrityStatus,
      });
      setPipelineState({
        ...IDLE_PIPELINE_STATE,
        stage1Canonical: 'verified',
        stage2MldsaSign: 'verified',
        stage3VerifierSig: 'rejected',
        stage4FreshnessMandate: 'rejected',
        stage5Eip712Attestation: 'unavailable',
        summaryNote: `Rejected by PQC Verifier (${result.data.code})`,
      });
      return;
    }

    // Real verified response from PQC verification service
    setVerifiedRequest(parsed.data.request);
    setVerifiedReceipt(result.data);
    setPipelineState({
      stage1Canonical: 'verified',
      stage2MldsaSign: 'verified',
      stage3VerifierSig: 'verified',
      stage4FreshnessMandate: 'verified',
      stage5Eip712Attestation: 'verified',
      stage6ContractEnforce: canExecuteOnChain ? 'idle' : 'unavailable',
      stage7Settlement: canExecuteOnChain ? 'idle' : 'unavailable',
      summaryNote: canExecuteOnChain
        ? 'ML-DSA-65 Verified & EIP-712 Attested · Ready to Execute On-Chain'
        : 'ML-DSA-65 Verified & EIP-712 Attested · Connect Wallet on Testnet to Execute',
    });
  };

  const handleExecuteOnChain = async () => {
    if (!verifiedRequest || !verifiedReceipt || !envConfig.vaultAddress) return;
    setOnChainError(null);
    setOnChainTxHash(null);
    setIsExecutingOnChain(true);

    setPipelineState((prev) => ({
      ...prev,
      stage6ContractEnforce: 'active',
      stage7Settlement: 'active',
      summaryNote: 'Submitting executePayment to QrygentVault…',
    }));

    try {
      const reqArg = {
        chainId: BigInt(verifiedRequest.chainId),
        vault: verifiedRequest.vault,
        agentId: verifiedRequest.agentId,
        keyId: verifiedRequest.keyId,
        mandateId: verifiedRequest.mandateId,
        token: verifiedRequest.token,
        recipient: verifiedRequest.recipient,
        amount: BigInt(verifiedRequest.amount),
        nonce: verifiedRequest.nonce,
        deadline: BigInt(verifiedRequest.deadline),
      };
      const attArg = {
        requestDigest: verifiedReceipt.attestation.requestDigest,
        agentId: verifiedReceipt.attestation.agentId,
        mandateId: verifiedReceipt.attestation.mandateId,
        nonce: verifiedReceipt.attestation.nonce,
        deadline: BigInt(verifiedReceipt.attestation.deadline),
      };

      const hash = await writeContractAsync({
        abi: QRYGENT_VAULT_ABI,
        address: envConfig.vaultAddress,
        functionName: 'executePayment',
        args: [reqArg, attArg, verifiedReceipt.attestation.signature],
      });

      setOnChainTxHash(hash);
      if (publicClient) {
        await publicClient.waitForTransactionReceipt({ hash });
      }

      setPipelineState({
        stage1Canonical: 'verified',
        stage2MldsaSign: 'verified',
        stage3VerifierSig: 'verified',
        stage4FreshnessMandate: 'verified',
        stage5Eip712Attestation: 'verified',
        stage6ContractEnforce: 'verified',
        stage7Settlement: 'verified',
        summaryNote: 'Payment Executed & Settled On-Chain',
      });

      void qc.invalidateQueries({ queryKey: ['payments'] });
      void qc.invalidateQueries({ queryKey: ['mandates'] });
      void qc.invalidateQueries({ queryKey: ['vault'] });
      void qc.invalidateQueries({ queryKey: ['security', 'smart-contract'] });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'On-chain executePayment reverted.';
      setOnChainError(msg);
      setPipelineState((prev) => ({
        ...prev,
        stage6ContractEnforce: 'rejected',
        stage7Settlement: 'rejected',
        summaryNote: 'Reverted by Smart Contract Policy Enforcement',
      }));
    } finally {
      setIsExecutingOnChain(false);
    }
  };

  const paymentsState = paymentsQuery.data;
  const txExplorerUrl = onChainTxHash ? buildExplorerTxUrl(onChainTxHash) : null;

  const liveMandates =
    mandatesQuery.data?.status === 'ready' ? mandatesQuery.data.data : [];
  const activeMandates = liveMandates.filter((m) => m.status === 'active');
  const selectedMandate =
    activeMandates.find((m) => m.mandateId === selectedMandateId) ?? activeMandates[0] ?? null;

  const tokenDecimals =
    vaultQuery.data?.status === 'ready' ? vaultQuery.data.data.tokenDecimals : 6;
  const tokenSymbol =
    vaultQuery.data?.status === 'ready' ? vaultQuery.data.data.tokenSymbol : 'tUSD8';

  const cliChainId = envConfig.chainId ? String(envConfig.chainId) : '44005';
  const cliVault =
    envConfig.vaultAddress ?? '0x22e3cf5439069d808db3fbda773a42afdc641656';
  const cliToken =
    selectedMandate?.token ??
    envConfig.tokenAddress ??
    '0x456569838f1d43009A91ebA4263147Afd7233483';
  const cliMandateId =
    selectedMandate?.mandateId ?? '<PASTE_MANDATE_ID_BYTES32>';
  const cliRecipient =
    selectedMandate?.approvedRecipients[0] ??
    wallet.address ??
    '<PASTE_APPROVED_RECIPIENT_0x>';
  const cliAmountBigInt = selectedMandate
    ? (() => {
        const cap = selectedMandate.maxPerPayment;
        const rem =
          selectedMandate.aggregateBudget > selectedMandate.spentAmount
            ? selectedMandate.aggregateBudget - selectedMandate.spentAmount
            : 0n;
        const minLimit = cap < rem ? cap : rem;
        return minLimit > 100000n ? 100000n : minLimit > 0n ? minLimit : 100000n;
      })()
    : 100000n;
  const cliAmount = cliAmountBigInt.toString();

  const cliModeSuffix =
    cliMode === 'tamper-amount'
      ? ' --tamper-amount 999999999'
      : cliMode === 'corrupt-sig'
        ? ' --corrupt-signature'
        : '';

  const signCommand =
    `npm --prefix pqc-service run agent:cli -- sign ` +
    `--chain-id ${cliChainId} ` +
    `--vault ${cliVault} ` +
    `--token ${cliToken} ` +
    `--mandate-id ${cliMandateId} ` +
    `--recipient ${cliRecipient} ` +
    `--amount ${cliAmount}${cliModeSuffix}`;

  const attestationSignerMissing =
    healthQuery.data?.reachable === true &&
    healthQuery.data.details?.attestationSignerReady === false;

  return (
    <div className="space-y-8">
      <SectionHeader
        index="05"
        eyebrow="Cryptographic Payment Execution"
        title="Payment Activity & Verification"
        description="Submit real ML-DSA-65 signed payment envelopes to the PQC verification service, inspect returned EIP-712 attestations, and execute directly against QrygentVault on-chain."
        actions={
          <ZoneBadge tone={envConfig.capabilities.hasPqcVerifierConfig ? 'pqc' : 'warning'}>
            {envConfig.capabilities.hasPqcVerifierConfig
              ? `POST ${envConfig.pqcServiceBaseUrl ?? ''}/v1/payments/verify`
              : 'Verifier URL Unset'}
          </ZoneBadge>
        }
      />

      {/* Live 7-Stage Pipeline Reflecting Real Request State */}
      <DualStageAuthPipeline state={pipelineState} />

      {/* Step 1: Real Agent CLI Signer Helper */}
      <PqcDarkCard className="p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-mono text-[10px] uppercase tracking-widest text-[#B8F229] flex items-center gap-1.5">
              <Terminal className="w-3.5 h-3.5" />
              Step 1 · Sign a Real ML-DSA-65 Payment Envelope Locally
            </div>
            <p className="text-xs text-[#9C9A91] mt-1">
              Run one of the commands below in your terminal using your local{' '}
              <code>.qrygent-local/agent-01.mldsa-key.json</code> keyfile, then paste the printed
              JSON envelope into the form below.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] uppercase">
            {(
              [
                { id: 'valid', label: 'Valid Payment' },
                { id: 'tamper-amount', label: 'Tamper Amount (Negative Test)' },
                { id: 'corrupt-sig', label: 'Corrupt Sig (Negative Test)' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCliMode(tab.id)}
                className={`px-2.5 py-1.5 border cursor-pointer transition-colors ${
                  cliMode === tab.id
                    ? tab.id === 'valid'
                      ? 'bg-[#B8F229] text-[#0D0E0D] border-[#B8F229] font-semibold'
                      : 'bg-[#C81E3A] text-white border-[#C81E3A] font-semibold'
                    : 'bg-[#151714] text-[#9C9A91] border-[#262924] hover:text-[#F4F1EA]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {activeMandates.length > 0 ? (
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label
              htmlFor="cli-mandate-select"
              className="font-mono text-[10px] uppercase tracking-wider text-[#9C9A91]"
            >
              Auto-fill From Active Mandate:
            </label>
            <select
              id="cli-mandate-select"
              value={selectedMandate?.mandateId ?? ''}
              onChange={(e) => setSelectedMandateId(e.target.value)}
              className="px-2.5 py-1.5 bg-[#151714] border border-[#2F332C] text-[#F4F1EA] font-mono text-[11px] focus:outline-none focus:border-[#B8F229]"
            >
              {activeMandates.map((m) => {
                const rem =
                  m.aggregateBudget > m.spentAmount ? m.aggregateBudget - m.spentAmount : 0n;
                return (
                  <option key={m.mandateId} value={m.mandateId}>
                    {truncateHex(m.mandateId, 8, 6)} · Cap{' '}
                    {formatBaseUnits(m.maxPerPayment, tokenDecimals)} {tokenSymbol} · Rem{' '}
                    {formatBaseUnits(rem, tokenDecimals)} {tokenSymbol}
                  </option>
                );
              })}
            </select>
          </div>
        ) : null}

        <div className="relative">
          <pre className="p-3 pr-28 bg-[#151714] border border-[#262924] font-mono text-[11px] text-[#F4F1EA] overflow-x-auto select-all whitespace-pre-wrap break-all">
            {signCommand}
          </pre>
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(signCommand);
                setCopiedCli(true);
                setTimeout(() => setCopiedCli(false), 1800);
              } catch {
                // Clipboard unavailable
              }
            }}
            className="absolute top-2 right-2 inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#2F332C] bg-[#0D0E0D] text-[#F4F1EA] hover:border-[#B8F229] hover:text-[#B8F229] font-mono text-[10px] uppercase tracking-wider cursor-pointer transition-colors"
          >
            {copiedCli ? (
              <>
                <Check className="w-3 h-3 text-[#B8F229]" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                Copy
              </>
            )}
          </button>
        </div>

        <div className="font-mono text-[10px] text-[#9C9A91]">
          {cliMode === 'valid'
            ? `Signs ${formatBaseUnits(cliAmountBigInt, tokenDecimals)} ${tokenSymbol} (${cliAmount} base units) with ML-DSA-65. Expected result: Layer 1 ML-DSA-65 Verified → EIP-712 Attestation issued.`
            : cliMode === 'tamper-amount'
              ? 'Signs valid request then mutates amount to 999999999 after signing. Expected result: Fail-closed INVALID_SIGNATURE (Tampered) — zero attestation issued.'
              : 'Flips bits in the 3,309-byte ML-DSA-65 signature. Expected result: Fail-closed INVALID_SIGNATURE — zero attestation issued.'}
        </div>
      </PqcDarkCard>

      {attestationSignerMissing ? (
        <div
          role="alert"
          className="p-4 border border-[#B45309]/40 bg-[#B45309]/10 text-xs text-[#141412] flex items-start gap-2.5"
        >
          <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-mono text-[11px] uppercase tracking-wider font-semibold text-[#B45309]">
              PQC Verifier Online — Attestation Signing Key Not Configured Yet
            </div>
            <p className="text-[#5F5E56] leading-relaxed">
              <code>pqc-service</code> is reachable, but{' '}
              <code>VERIFIER_ATTESTATION_PRIVATE_KEY</code> is not set in{' '}
              <code>pqc-service/.env</code>. Negative signature tests will reject honestly, while
              valid requests require the verifier attestation key (matching on-chain{' '}
              <code>verifierSigner()</code>) to issue an EIP-712 attestation.
            </p>
          </div>
        </div>
      ) : null}

      {/* Real PQC Verifier Submission Console */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <LedgerCard className="lg:col-span-7 p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#141412]/10">
            <h2 className="font-mono text-xs uppercase tracking-wider font-semibold text-[#141412] flex items-center gap-2">
              <FileCode2 className="w-4 h-4" />
              Submit Signed ML-DSA-65 Envelope
            </h2>
            <span className="font-mono text-[10px] text-[#5F5E56]">docs/API.md §4</span>
          </div>

          <form onSubmit={handleSubmitVerification} className="space-y-4" noValidate>
            <div>
              <label
                htmlFor="payment-envelope"
                className="block font-mono text-[10px] uppercase tracking-wider text-[#5F5E56] mb-1.5"
              >
                Canonical Request + ML-DSA-65 Signature JSON
              </label>
              <textarea
                id="payment-envelope"
                rows={11}
                value={envelopeText}
                onChange={(e) => setEnvelopeText(e.target.value)}
                placeholder={ENVELOPE_PLACEHOLDER}
                className="w-full p-3 border border-[#141412]/25 bg-[#F7F5F0] font-mono text-[11px] leading-relaxed focus:outline-none focus:border-[#2B59C3] focus:bg-white"
              />
            </div>

            {parseError ? (
              <ErrorAlert
                title="Canonical Envelope Validation Failed"
                code="MALFORMED_REQUEST"
                message={parseError}
              />
            ) : null}

            {serviceError ? (
              <ErrorAlert
                title="PQC Verifier Request Failed"
                code={serviceError.code}
                message={serviceError.message}
              />
            ) : null}

            {rejection ? (
              <ErrorAlert
                title="Payment Request Rejected by PQC Verifier"
                code={rejection.code}
                message={rejection.message}
              />
            ) : null}

            <button
              type="submit"
              disabled={verifyMutation.isPending}
              className="w-full py-3 px-4 bg-[#0D0E0D] text-[#B8F229] font-mono text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer hover:bg-[#1a1c19] disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              {verifyMutation.isPending
                ? 'Verifying ML-DSA-65 Signature…'
                : 'Verify Signature & Request EIP-712 Attestation'}
            </button>
          </form>
        </LedgerCard>

        {/* Verification & Attestation Receipt Inspector */}
        <PqcDarkCard className="lg:col-span-5 p-6 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#262924]">
              <span className="font-mono text-[10px] uppercase tracking-widest text-[#B8F229]">
                Cryptographic Receipt Inspector
              </span>
              <span className="font-mono text-[10px] text-[#9C9A91]">
                {onChainTxHash
                  ? 'SETTLED'
                  : verifiedReceipt
                    ? 'ATTESTED'
                    : rejection
                      ? 'REJECTED'
                      : 'AWAITING RESPONSE'}
              </span>
            </div>

            {verifiedReceipt ? (
              <div className="space-y-3 font-mono text-xs">
                <div className="flex items-center gap-2 text-[#B8F229]">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>ML-DSA-65 Verified · EIP-712 Attestation Issued</span>
                </div>
                <dl className="divide-y divide-[#262924] text-[11px]">
                  <div className="py-2 flex justify-between gap-2">
                    <dt className="text-[#9C9A91]">Algorithm</dt>
                    <dd className="text-[#B8F229]">
                      {verifiedReceipt.verification?.algorithm ?? 'ML-DSA-65'} (FIPS 204)
                    </dd>
                  </div>
                  <div className="py-2 flex justify-between gap-2">
                    <dt className="text-[#9C9A91]">Payload Integrity</dt>
                    <dd className="text-[#B8F229] uppercase">
                      {verifiedReceipt.verification?.integrityStatus ?? 'intact'}
                    </dd>
                  </div>
                  {verifiedReceipt.verification?.publicKeyFingerprint ? (
                    <div className="py-2 flex justify-between gap-2">
                      <dt className="text-[#9C9A91]">Public-Key Fingerprint</dt>
                      <dd className="text-[#F4F1EA]">
                        {verifiedReceipt.verification.publicKeyFingerprint.slice(0, 22)}…
                      </dd>
                    </div>
                  ) : null}
                  <div className="py-2 flex justify-between gap-2">
                    <dt className="text-[#9C9A91]">Request ID</dt>
                    <dd className="text-[#F4F1EA]">{verifiedReceipt.requestId}</dd>
                  </div>
                  <div className="py-2 flex justify-between gap-2">
                    <dt className="text-[#9C9A91]">Mandate ID</dt>
                    <dd className="text-[#F4F1EA]">
                      {truncateHex(verifiedReceipt.attestation.mandateId, 10, 6)}
                    </dd>
                  </div>
                  <div className="py-2 flex justify-between gap-2">
                    <dt className="text-[#9C9A91]">Request Digest</dt>
                    <dd className="text-[#F4F1EA]">
                      {truncateHex(verifiedReceipt.attestation.requestDigest, 10, 8)}
                    </dd>
                  </div>
                  <div className="py-2 flex justify-between gap-2">
                    <dt className="text-[#9C9A91]">Authorized Verifier</dt>
                    <dd className="text-[#F4F1EA]">
                      {truncateHex(verifiedReceipt.attestation.verifier, 8, 6)}
                    </dd>
                  </div>
                  {verifiedReceipt.verification?.verifiedAt ? (
                    <div className="py-2 flex justify-between gap-2">
                      <dt className="text-[#9C9A91]">Verified At</dt>
                      <dd className="text-[#F4F1EA]">{verifiedReceipt.verification.verifiedAt}</dd>
                    </div>
                  ) : null}
                  <div className="py-2 flex justify-between gap-2">
                    <dt className="text-[#9C9A91]">Attestation Deadline</dt>
                    <dd className="text-[#F4F1EA]">
                      {formatUtcTimestamp(verifiedReceipt.attestation.deadline)}
                    </dd>
                  </div>
                  <div className="py-2 flex justify-between gap-2">
                    <dt className="text-[#9C9A91]">Nonce</dt>
                    <dd className="text-[#F4F1EA]">
                      {truncateHex(verifiedReceipt.attestation.nonce, 10, 6)}
                    </dd>
                  </div>
                </dl>

                {onChainError ? (
                  <div className="p-3 bg-[#C81E3A]/15 border border-[#C81E3A]/50 text-[11px] text-[#fca5a5]">
                    <div className="font-semibold uppercase mb-1">
                      Smart Contract Enforcement Reverted
                    </div>
                    <p className="break-words">{onChainError}</p>
                  </div>
                ) : null}

                {onChainTxHash ? (
                  <div className="p-3 bg-[#B8F229]/15 border border-[#B8F229]/40 text-[11px] text-[#B8F229] flex items-center justify-between gap-2">
                    <span>Settled On-Chain: {truncateHex(onChainTxHash, 8, 6)}</span>
                    {txExplorerUrl ? (
                      <a
                        href={txExplorerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 underline"
                      >
                        Explorer <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : null}
                  </div>
                ) : null}

                <button
                  type="button"
                  onClick={handleExecuteOnChain}
                  disabled={!canExecuteOnChain || isExecutingOnChain}
                  className="w-full py-2.5 px-4 bg-[#B8F229] text-[#0D0E0D] font-mono text-xs font-semibold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer hover:bg-[#c8f752] disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <Zap className="w-3.5 h-3.5" />
                  {isExecutingOnChain
                    ? 'Executing On-Chain…'
                    : canExecuteOnChain
                      ? 'Execute Authorized Payment On-Chain'
                      : 'Connect Wallet on Verified Testnet to Execute'}
                </button>
              </div>
            ) : rejection ? (
              <div className="space-y-3 text-xs">
                <div className="flex items-center gap-2 text-[#f87171] font-mono">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>VERIFICATION REJECTED: {rejection.code}</span>
                </div>
                <div className="font-mono text-[11px] text-[#9C9A91]">
                  Payload Integrity:{' '}
                  <span className="text-[#f87171] uppercase">
                    {rejection.integrityStatus === 'tampered_or_invalid'
                      ? 'Tampered or Invalid Signature'
                      : 'Rejected Before Attestation'}
                  </span>
                </div>
                <p className="text-[#9C9A91] leading-relaxed">{rejection.message}</p>
                <p className="font-mono text-[10px] text-[#7D7B73]">
                  Fail-closed: no EIP-712 attestation was issued.
                </p>
              </div>
            ) : (
              <div className="py-8 space-y-2 text-xs text-[#9C9A91]">
                <p className="text-[#F4F1EA] font-medium">No Verification Executed Yet</p>
                <p className="leading-relaxed">
                  Qrygent never displays an &ldquo;ML-DSA-65 Verified&rdquo; state without an actual
                  schema-validated response from <code>POST /v1/payments/verify</code>.
                </p>
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-[#262924] font-mono text-[10px] text-[#7D7B73]">
            Algorithm: ML-DSA-65 (Agent Intent) → ECDSA EIP-712 (Verifier Attestation) → QrygentVault
          </div>
        </PqcDarkCard>
      </div>

      {/* Historical Payment Table */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-mono text-xs uppercase tracking-widest text-[#141412] font-semibold">
            On-Chain Payment History
          </h2>
          <button
            type="button"
            onClick={() => paymentsQuery.refetch()}
            className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase text-[#5F5E56] hover:text-[#141412] cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${paymentsQuery.isFetching ? 'animate-spin' : ''}`} />
            Refresh Chain
          </button>
        </div>

        {paymentsState?.status === 'unconfigured' ? (
          <UnavailableIntegrationCard
            title="On-Chain Payment History Unavailable"
            reason={paymentsState.reason}
            missing={paymentsState.missing}
            owner={paymentsState.owner}
          />
        ) : paymentsState?.status === 'error' ? (
          <ErrorAlert title="Failed to Read On-Chain Payments" message={paymentsState.message} />
        ) : paymentsState?.status === 'ready' ? (
          paymentsState.data.length === 0 ? (
            <LedgerCard className="p-6 text-xs text-[#5F5E56]">
              Connected to QrygentVault. Zero payments have been executed on-chain yet.
            </LedgerCard>
          ) : (
            <LedgerCard className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#141412]/15 bg-[#F7F5F0] font-mono text-[10px] uppercase tracking-wider text-[#5F5E56]">
                      <th className="py-3 px-5">Amount</th>
                      <th className="py-3 px-4">Recipient</th>
                      <th className="py-3 px-4">Agent / Mandate</th>
                      <th className="py-3 px-4">Verification</th>
                      <th className="py-3 px-4">Execution</th>
                      <th className="py-3 px-5">Transaction</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#141412]/10 font-mono text-xs">
                    {paymentsState.data.map((p) => {
                      const url = p.txHash ? buildExplorerTxUrl(p.txHash) : null;
                      return (
                        <tr key={p.id} className="hover:bg-[#F7F5F0]/60">
                          <td className="py-3.5 px-5 font-semibold text-[#141412] whitespace-nowrap">
                            {formatBaseUnits(p.amount, p.tokenDecimals)} {p.tokenSymbol}
                          </td>
                          <td className="py-3.5 px-4 text-[#141412] whitespace-nowrap">
                            {truncateHex(p.recipient, 6, 4)}
                          </td>
                          <td className="py-3.5 px-4 text-[11px] text-[#5F5E56] whitespace-nowrap">
                            <div>Agent: {truncateHex(p.agentId, 6, 4)}</div>
                            <div>Mandate: {truncateHex(p.mandateId, 6, 4)}</div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <ZoneBadge tone="pqc">{p.algorithm}</ZoneBadge>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <ZoneBadge tone="vault">{p.executionStatus}</ZoneBadge>
                          </td>
                          <td className="py-3.5 px-5 whitespace-nowrap">
                            {p.txHash ? (
                              url ? (
                                <a
                                  href={url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 text-[#2B59C3] hover:underline"
                                >
                                  {truncateHex(p.txHash, 6, 4)}
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              ) : (
                                truncateHex(p.txHash, 6, 4)
                              )
                            ) : (
                              '—'
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </LedgerCard>
          )
        ) : null}
      </section>
    </div>
  );
}

import { useState, useSyncExternalStore, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { isAddress, type Address, type Hex } from 'viem';
import { usePublicClient, useWriteContract } from 'wagmi';
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  RefreshCw,
  Repeat,
  Send,
  ShieldAlert,
  ShieldOff,
  Sparkles,
  Terminal,
  Zap,
} from 'lucide-react';
import { buildExplorerTxUrl } from '../config/chain';
import { envConfig } from '../config/env';
import type {
  CanonicalPaymentRequest,
  PaymentVerificationEnvelope,
  VerificationSuccessResponse,
} from '../domain/types';
import {
  formatBaseUnits,
  formatUtcTimestamp,
  parseDecimalToBaseUnits,
  truncateHex,
} from '../domain/units';
import {
  useMandates,
  usePayments,
  useRegisterAgentKey,
  useVaultSummary,
  useVerifierHealth,
  useVerifyPayment,
  useWalletNetwork,
} from '../hooks/useQrygentData';
import {
  QRYGENT_VAULT_ABI,
  VAULT_CONTRACT_INTEGRATION,
} from '../services/contracts/vaultInterface';
import { useActiveVaultAddress } from '../services/contracts/activeVaultStore';
import {
  generateBrowserMldsa65Agent,
  getSessionTestAgents,
  saveSessionTestAgent,
  signPaymentWithSessionAgent,
  subscribeSessionTestAgents,
  type BrowserTamperMode,
} from '../services/pqcVerifier/browserAgentSimulator';
import { buildOwnerKeyAuthMessage } from '../services/pqcVerifier/client';
import { paymentVerificationEnvelopeSchema } from '../services/pqcVerifier/schemas';
import {
  DualStageAuthPipeline,
  IDLE_PIPELINE_STATE,
  type AuthorizationPipelineState,
} from '../components/pqc/DualStageAuthPipeline';
import {
  PromptInjectionArena,
  type ArenaScenarioId,
} from '../components/pqc/PromptInjectionArena';
import {
  ErrorAlert,
  LedgerCard,
  PqcDarkCard,
  SectionHeader,
  UnavailableIntegrationCard,
  ZoneBadge,
} from '../components/primitives/AtelierPrimitives';
import { HumanizedVerdictCard } from '../components/primitives/HumanizedVerdictCard';

const DEMO_FALLBACK_MANDATE_ID = `0x${'11'.repeat(32)}` as Hex;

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
    "amount": "100000",
    "nonce": "0x...",
    "deadline": 1796000000
  },
  "signature": "0x-encoded-ML-DSA-65-signature-from-agent-cli"
}`;

export function PaymentsPage() {
  const qc = useQueryClient();
  const wallet = useWalletNetwork();
  const activeVaultAddress = useActiveVaultAddress();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();
  const paymentsQuery = usePayments();
  const mandatesQuery = useMandates();
  const vaultQuery = useVaultSummary();
  const healthQuery = useVerifierHealth();
  const verifyMutation = useVerifyPayment();
  const registerMutation = useRegisterAgentKey();

  const sessionAgents = useSyncExternalStore(
    subscribeSessionTestAgents,
    getSessionTestAgents,
  );

  // Page mode: Prompt-Injection Arena vs. Interactive Signer vs. Advanced CLI / JSON
  const [pageMode, setPageMode] = useState<'arena' | 'easy' | 'advanced'>('arena');
  const [lastArenaScenarioId, setLastArenaScenarioId] = useState<ArenaScenarioId | null>(null);
  const [exportedAuditNotice, setExportedAuditNotice] = useState(false);

  // Easy mode simulator state
  const [selectedSessionAgentId, setSelectedSessionAgentId] = useState<string>('');
  const [selectedMandateId, setSelectedMandateId] = useState<string>('');
  const [easyAmountInput, setEasyAmountInput] = useState('0.1');
  const [easyRecipientInput, setEasyRecipientInput] = useState('');
  const [showRawEnvelope, setShowRawEnvelope] = useState(false);
  const [lastSignMeta, setLastSignMeta] = useState<{
    signMs: number;
    signatureBytes: number;
    tamperMode: BrowserTamperMode | 'replay';
  } | null>(null);
  const [lastSubmittedEnvelope, setLastSubmittedEnvelope] =
    useState<PaymentVerificationEnvelope | null>(null);
  const [isQuickCreatingAgent, setIsQuickCreatingAgent] = useState(false);

  // Advanced CLI state
  const [cliMode, setCliMode] = useState<'valid' | 'tamper-amount' | 'corrupt-sig'>('valid');
  const [copiedCli, setCopiedCli] = useState(false);

  // Shared verification & execution state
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
    activeVaultAddress &&
    VAULT_CONTRACT_INTEGRATION.abiReady,
  );

  const liveMandates = mandatesQuery.data?.status === 'ready' ? mandatesQuery.data.data : [];
  const activeMandates = liveMandates.filter((m) => m.status === 'active');
  const selectedMandate =
    activeMandates.find((m) => m.mandateId === selectedMandateId) ?? activeMandates[0] ?? null;

  const activeSessionAgent =
    sessionAgents.find((a) => a.agentId === selectedSessionAgentId) ?? sessionAgents[0] ?? null;

  const tokenDecimals =
    vaultQuery.data?.status === 'ready' ? vaultQuery.data.data.tokenDecimals : 6;
  const tokenSymbol =
    vaultQuery.data?.status === 'ready' ? vaultQuery.data.data.tokenSymbol : 'tUSD8';

  const resolvedRecipient =
    easyRecipientInput.trim() ||
    selectedMandate?.approvedRecipients[0] ||
    wallet.address ||
    '';

  const cliChainId = envConfig.chainId ? String(envConfig.chainId) : '44005';
  const cliVault = (activeVaultAddress ??
    '0x22e3cf5439069d808db3fbda773a42afdc641656') as Address;
  const cliToken = (selectedMandate?.token ??
    envConfig.tokenAddress ??
    '0x456569838f1d43009A91ebA4263147Afd7233483') as Address;
  const cliMandateId = selectedMandate?.mandateId ?? '<PASTE_MANDATE_ID_BYTES32>';
  const cliRecipient =
    selectedMandate?.approvedRecipients[0] ?? wallet.address ?? '<PASTE_APPROVED_RECIPIENT_0x>';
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

  const verifyEnvelopeObject = async (rawEnvelope: unknown) => {
    setParseError(null);
    setVerifiedRequest(null);
    setVerifiedReceipt(null);
    setRejection(null);
    setServiceError(null);
    setOnChainTxHash(null);
    setOnChainError(null);

    const parsed = paymentVerificationEnvelopeSchema.safeParse(rawEnvelope);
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
      summaryNote: 'Submitting Real ML-DSA-65 Signature to PQC Verifier…',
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
        summaryNote: `Blocked by Layer 1 PQC Verifier (${result.data.code})`,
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

  const handleSubmitVerification = async (e: FormEvent) => {
    e.preventDefault();
    setLastSignMeta(null);
    setLastArenaScenarioId(null);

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

    await verifyEnvelopeObject(rawJson);
  };

  const handleInlineCreateTestAgent = async () => {
    setParseError(null);
    setServiceError(null);

    if (!wallet.isConnected || !wallet.address) {
      setParseError(
        'Connect your EVM wallet in the left sidebar first so you can sign the free agent registration proof.',
      );
      return;
    }

    setIsQuickCreatingAgent(true);
    try {
      const generated = await generateBrowserMldsa65Agent('Treasury Settlement Agent');
      const timestamp = Math.floor(Date.now() / 1000);
      const message = buildOwnerKeyAuthMessage({
        action: 'REGISTER_AGENT_KEY',
        owner: wallet.address,
        agentId: generated.agentId,
        keyId: generated.keyId,
        publicKeyFingerprint: generated.publicKeyFingerprint,
        timestamp,
      });
      const ownerSignature = await wallet.signMessageAsync({ message });
      const res = await registerMutation.mutateAsync({
        agentId: generated.agentId,
        label: generated.label,
        owner: wallet.address,
        keyId: generated.keyId,
        publicKey: generated.publicKeyHex,
        timestamp,
        ownerSignature,
      });
      if (res.status === 'ready') {
        saveSessionTestAgent({ ...generated, registeredOwner: wallet.address });
        setSelectedSessionAgentId(generated.agentId);
      } else if (res.status === 'error') {
        setServiceError({ code: res.code, message: res.message });
      } else {
        setServiceError({ code: 'VERIFIER_UNCONFIGURED', message: res.reason });
      }
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Unable to create test agent.');
    } finally {
      setIsQuickCreatingAgent(false);
    }
  };

  const handleRunArenaScenario = async (params: {
    scenarioId: ArenaScenarioId;
    tamperMode: BrowserTamperMode;
    recipientOverride?: Address;
    amountDecimal: string;
  }) => {
    setParseError(null);
    setLastArenaScenarioId(params.scenarioId);
    if (!activeSessionAgent) {
      setParseError('Create a 1-click ML-DSA-65 agent key first before running the arena.');
      return;
    }

    const fallbackRecipient =
      resolvedRecipient || activeSessionAgent.registeredOwner || '';
    const targetRecipient = params.recipientOverride ?? fallbackRecipient;
    if (!isAddress(targetRecipient)) {
      setParseError(
        'Connect your wallet or enter a valid 0x recipient address before running this scenario.',
      );
      return;
    }

    let amountBaseUnits: bigint;
    try {
      amountBaseUnits = parseDecimalToBaseUnits(params.amountDecimal, tokenDecimals);
      if (amountBaseUnits <= 0n) {
        amountBaseUnits = 100000n;
      }
    } catch {
      amountBaseUnits = 100000n;
    }

    const signed = signPaymentWithSessionAgent(activeSessionAgent, {
      chainId: cliChainId,
      vault: cliVault,
      mandateId: (selectedMandate?.mandateId as Hex | undefined) ?? DEMO_FALLBACK_MANDATE_ID,
      token: cliToken,
      recipient: targetRecipient as Address,
      amountBaseUnits: amountBaseUnits.toString(),
      tamperMode: params.tamperMode,
    });

    setLastSignMeta({
      signMs: signed.signMs,
      signatureBytes: signed.signatureBytes,
      tamperMode: params.tamperMode,
    });
    if (params.tamperMode === 'none') {
      setLastSubmittedEnvelope(signed.envelope);
    }
    setEnvelopeText(JSON.stringify(signed.envelope, null, 2));
    await verifyEnvelopeObject(signed.envelope);
  };

  const handleExportAuditProof = () => {
    if (!verifiedReceipt && !rejection) return;
    const outcome = onChainTxHash ? 'SETTLED' : verifiedReceipt ? 'APPROVED' : 'BLOCKED';
    const proofPayload = {
      qrygentAuditProofVersion: '1.0',
      exportedAt: new Date().toISOString(),
      protocol: 'Qrygent Hybrid Post-Quantum Agent Payment Authorization',
      network: {
        name: 'QDay Aevum Testnet',
        chainId: cliChainId,
        vaultAddress: cliVault,
      },
      outcome,
      arenaScenario: lastArenaScenarioId ?? 'custom-envelope',
      layer1PqcVerification: verifiedReceipt
        ? {
          status: 'verified',
          algorithm: verifiedReceipt.verification?.algorithm ?? 'ML-DSA-65',
          nistStandard: 'FIPS 204',
          integrityStatus: verifiedReceipt.verification?.integrityStatus ?? 'intact',
          publicKeyFingerprint: verifiedReceipt.verification?.publicKeyFingerprint ?? null,
          signatureBytes: lastSignMeta?.signatureBytes ?? 3309,
          browserSignMs: lastSignMeta?.signMs ?? null,
        }
        : {
          status: 'rejected',
          algorithm: 'ML-DSA-65',
          nistStandard: 'FIPS 204',
          rejectionCode: rejection?.code ?? 'UNKNOWN',
          rejectionMessage: rejection?.message ?? '',
          integrityStatus: rejection?.integrityStatus ?? 'unchecked',
        },
      canonicalPaymentRequest: verifiedRequest ?? lastSubmittedEnvelope?.request ?? null,
      eip712Attestation: verifiedReceipt ? verifiedReceipt.attestation : null,
      layer2OnChainSettlement: {
        txHash: onChainTxHash,
        explorerUrl: txExplorerUrl,
        revertReason: onChainError,
      },
    };

    const blob = new Blob([JSON.stringify(proofPayload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    link.download = `qrygent-audit-proof-${outcome.toLowerCase()}-${ts}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setExportedAuditNotice(true);
    setTimeout(() => setExportedAuditNotice(false), 2200);
  };

  const handleRunEasySimulation = async (mode: BrowserTamperMode) => {
    setParseError(null);
    setLastArenaScenarioId(null);
    if (!activeSessionAgent) {
      setParseError('Create a 1-click Test AI Agent above first before signing a payment.');
      return;
    }
    if (!isAddress(resolvedRecipient)) {
      setParseError('Enter a valid 0x recipient wallet address before running the simulation.');
      return;
    }

    let amountBaseUnits: bigint;
    try {
      amountBaseUnits = parseDecimalToBaseUnits(easyAmountInput, tokenDecimals);
      if (amountBaseUnits <= 0n) {
        setParseError('Payment amount must be greater than zero.');
        return;
      }
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Invalid payment amount.');
      return;
    }

    const signed = signPaymentWithSessionAgent(activeSessionAgent, {
      chainId: cliChainId,
      vault: cliVault,
      mandateId: (selectedMandate?.mandateId as Hex | undefined) ?? DEMO_FALLBACK_MANDATE_ID,
      token: cliToken,
      recipient: resolvedRecipient as Address,
      amountBaseUnits: amountBaseUnits.toString(),
      tamperMode: mode,
    });

    setLastSignMeta({
      signMs: signed.signMs,
      signatureBytes: signed.signatureBytes,
      tamperMode: mode,
    });
    if (mode === 'none') {
      setLastSubmittedEnvelope(signed.envelope);
    }
    setEnvelopeText(JSON.stringify(signed.envelope, null, 2));
    await verifyEnvelopeObject(signed.envelope);
  };

  const handleReplayLastPayment = async () => {
    if (!lastSubmittedEnvelope) return;
    setLastSignMeta({
      signMs: 0,
      signatureBytes: 3309,
      tamperMode: 'replay',
    });
    setEnvelopeText(JSON.stringify(lastSubmittedEnvelope, null, 2));
    await verifyEnvelopeObject(lastSubmittedEnvelope);
  };

  const handleExecuteOnChain = async () => {
    const executionVault = verifiedRequest?.vault ?? activeVaultAddress;
    if (!verifiedRequest || !verifiedReceipt || !executionVault) return;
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
        address: executionVault,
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

  let easyAmountPreviewUnits: string | null = null;
  try {
    if (easyAmountInput.trim()) {
      easyAmountPreviewUnits = parseDecimalToBaseUnits(easyAmountInput, tokenDecimals).toString();
    }
  } catch {
    easyAmountPreviewUnits = null;
  }

  return (
    <div className="space-y-8">
      <SectionHeader
        index="05"
        eyebrow="Cryptographic Payment Execution"
        title="Payment Activity & Verification"
        description="Test real NIST FIPS 204 ML-DSA-65 payment signing, watch tampering and replay attacks get blocked fail-closed in real time, and execute verified payments on QrygentVault."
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
            <p className="text-[#56595C] leading-relaxed">
              The verification service is online, so negative signature and tamper checks run
              immediately and fail closed. Issuing signed EIP-712 attestations for valid payments
              requires the server&apos;s verifier attestation key to be configured for{' '}
              <code>verifierSigner()</code>.
            </p>
          </div>
        </div>
      ) : null}

      {/* Mode Switcher: Prompt-Injection Arena vs. Interactive Signer vs. CLI / Raw Envelope */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap border border-[#E2DFD7] bg-[#EFECE4] p-1 rounded-[2px]">
          <button
            type="button"
            onClick={() => setPageMode('arena')}
            className={`px-3.5 py-2 font-mono text-[11px] uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer transition-colors rounded-[2px] ${pageMode === 'arena'
              ? 'bg-[#0D3B2E] text-[#D4F857] font-semibold'
              : 'text-[#56595C] hover:text-[#0E1012]'
              }`}
          >
            <Bot className="w-3.5 h-3.5" />
            Prompt-Injection Arena
          </button>
          <button
            type="button"
            onClick={() => setPageMode('easy')}
            className={`px-3.5 py-2 font-mono text-[11px] uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer transition-colors rounded-[2px] ${pageMode === 'easy'
              ? 'bg-[#0D3B2E] text-[#D4F857] font-semibold'
              : 'text-[#56595C] hover:text-[#0E1012]'
              }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Interactive Signer
          </button>
          <button
            type="button"
            onClick={() => setPageMode('advanced')}
            className={`px-3.5 py-2 font-mono text-[11px] uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer transition-colors rounded-[2px] ${pageMode === 'advanced'
              ? 'bg-[#0D3B2E] text-[#D4F857] font-semibold'
              : 'text-[#56595C] hover:text-[#0E1012]'
              }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            CLI / Raw Envelope
          </button>
        </div>
        <span className="font-mono text-[10px] text-[#56595C]">
          Real NIST FIPS 204 ML-DSA-65 (3,309-byte signatures)
        </span>
      </div>

      {/* Interactive Console + Live Receipt Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-5">
          {pageMode === 'arena' ? (
            <div data-tour="payments-simulator" className="space-y-4">
              <PromptInjectionArena
                activeSessionAgent={activeSessionAgent}
                approvedRecipient={
                  resolvedRecipient || activeSessionAgent?.registeredOwner || ''
                }
                tokenSymbol={tokenSymbol}
                isVerifying={verifyMutation.isPending}
                isCreatingAgent={isQuickCreatingAgent || wallet.isSigningMessage}
                onCreateAgent={handleInlineCreateTestAgent}
                onRunScenario={handleRunArenaScenario}
              />

              {parseError ? (
                <ErrorAlert
                  title="Arena Check Blocked"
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
                <HumanizedVerdictCard
                  error={rejection.message}
                  code={rejection.code}
                  layer="PQC_VERIFIER"
                  extraHexProof={envelopeText || undefined}
                />
              ) : null}
            </div>
          ) : pageMode === 'easy' ? (
            <div data-tour="payments-simulator">
              <LedgerCard className="p-6 space-y-5">
                <div className="space-y-1 pb-3 border-b border-[#E2DFD7]">
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#0D3B2E] font-semibold">
                    Interactive Post-Quantum Payment Signer
                  </div>
                  <h2 className="font-display text-xl font-semibold text-[#0E1012]">
                    Sign &amp; Verify an Agent Payment
                  </h2>
                  <p className="text-xs text-[#56595C] leading-relaxed">
                    Signs a canonical payment instruction with a real 3,309-byte ML-DSA-65 signature
                    and submits it to the live verification service. Run negative security checks
                    below to confirm fail-closed tamper, signature, and replay protection.
                  </p>
                </div>

                {!activeSessionAgent ? (
                  <div className="p-4 bg-[#F7F5F0] border border-[#141412]/20 space-y-3">
                    <div className="text-xs font-semibold text-[#141412]">
                      Step 1 · Create a Test AI Agent (Takes 2 Seconds)
                    </div>
                    <p className="text-xs text-[#5F5E56] leading-relaxed">
                      You need a registered ML-DSA-65 AI agent key in memory to click-sign payments.
                      Click below to generate a real keypair and register it with 1 free MetaMask
                      signature (or go to{' '}
                      <Link to="/app/agents" className="underline text-[#0D3B2E] font-medium">
                        Agent ID Cards
                      </Link>
                      ).
                    </p>
                    <button
                      type="button"
                      onClick={handleInlineCreateTestAgent}
                      disabled={isQuickCreatingAgent || wallet.isSigningMessage}
                      className="px-4 py-2.5 bg-[#0D0E0D] text-[#B8F229] font-mono text-xs uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer hover:bg-[#1a1c19] disabled:opacity-50"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      {isQuickCreatingAgent || wallet.isSigningMessage
                        ? 'Generating ML-DSA-65 Key & Signing…'
                        : '1-Click Create & Register Test AI Agent'}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Active Browser Agent Selector */}
                    <div className="p-3 bg-[#F7F5F0] border border-[#2E4A00]/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div>
                        <span className="font-mono text-[10px] uppercase text-[#5F5E56] block">
                          Signing As (Real ML-DSA-65 Key in Session Memory)
                        </span>
                        <span className="font-semibold text-[#141412]">
                          {activeSessionAgent.label}{' '}
                          <code className="font-mono text-[11px] text-[#5F5E56]">
                            ({truncateHex(activeSessionAgent.agentId, 6, 4)})
                          </code>
                        </span>
                      </div>
                      {sessionAgents.length > 1 ? (
                        <select
                          aria-label="Choose browser test agent"
                          value={activeSessionAgent.agentId}
                          onChange={(e) => setSelectedSessionAgentId(e.target.value)}
                          className="px-2.5 py-1.5 border border-[#141412]/25 bg-white font-mono text-[11px]"
                        >
                          {sessionAgents.map((a) => (
                            <option key={a.agentId} value={a.agentId}>
                              {a.label} ({truncateHex(a.agentId, 6, 4)})
                            </option>
                          ))}
                        </select>
                      ) : (
                        <ZoneBadge tone="pqc">ML-DSA-65 Ready</ZoneBadge>
                      )}
                    </div>

                    {/* Plain-English Payment Inputs */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label
                          htmlFor="easy-amount"
                          className="block font-mono text-[10px] uppercase tracking-wider text-[#5F5E56] mb-1"
                        >
                          Amount to Send ({tokenSymbol})
                        </label>
                        <input
                          id="easy-amount"
                          type="text"
                          inputMode="decimal"
                          value={easyAmountInput}
                          onChange={(e) => setEasyAmountInput(e.target.value)}
                          placeholder="0.1"
                          className="w-full px-3 py-2 border border-[#141412]/25 bg-white font-mono text-sm focus:outline-none focus:border-[#2B59C3]"
                        />
                        {easyAmountPreviewUnits ? (
                          <div className="font-mono text-[10px] text-[#5F5E56] mt-1">
                            = {easyAmountPreviewUnits} base units ({tokenDecimals} decimals)
                          </div>
                        ) : null}
                      </div>

                      <div>
                        <label
                          htmlFor="easy-recipient"
                          className="block font-mono text-[10px] uppercase tracking-wider text-[#5F5E56] mb-1"
                        >
                          Recipient Wallet Address
                        </label>
                        <input
                          id="easy-recipient"
                          type="text"
                          value={easyRecipientInput}
                          onChange={(e) => setEasyRecipientInput(e.target.value)}
                          placeholder={
                            resolvedRecipient || '0xRecipientAddress...'
                          }
                          className="w-full px-3 py-2 border border-[#141412]/25 bg-white font-mono text-xs focus:outline-none focus:border-[#2B59C3]"
                        />
                        <div className="font-mono text-[10px] text-[#5F5E56] mt-1 truncate">
                          Using: {resolvedRecipient ? truncateHex(resolvedRecipient, 8, 6) : 'Enter 0x address'}
                        </div>
                      </div>
                    </div>

                    {activeMandates.length > 0 ? (
                      <div>
                        <label
                          htmlFor="easy-mandate-select"
                          className="block font-mono text-[10px] uppercase tracking-wider text-[#5F5E56] mb-1"
                        >
                          Spending Rule (Active On-Chain Mandate)
                        </label>
                        <select
                          id="easy-mandate-select"
                          value={selectedMandate?.mandateId ?? ''}
                          onChange={(e) => setSelectedMandateId(e.target.value)}
                          className="w-full px-3 py-2 border border-[#141412]/25 bg-white font-mono text-xs focus:outline-none focus:border-[#2B59C3]"
                        >
                          {activeMandates.map((m) => {
                            const rem =
                              m.aggregateBudget > m.spentAmount
                                ? m.aggregateBudget - m.spentAmount
                                : 0n;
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
                    ) : (
                      <div className="p-2.5 bg-[#F7F5F0] border border-[#141412]/10 text-[11px] text-[#5F5E56]">
                        No on-chain mandate found yet — using demo Mandate ID{' '}
                        <code>{truncateHex(DEMO_FALLBACK_MANDATE_ID, 6, 4)}</code> so you can test
                        real Layer 1 ML-DSA-65 signing, tampering, and replay defense immediately.
                      </div>
                    )}

                    {/* 4 Crystal-Clear 1-Click Test Actions */}
                    <div className="space-y-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => handleRunEasySimulation('none')}
                        disabled={verifyMutation.isPending}
                        className="w-full py-3 px-4 bg-[#0D0E0D] text-[#B8F229] font-mono text-xs font-semibold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer hover:bg-[#1a1c19] disabled:opacity-50"
                      >
                        <Send className="w-3.5 h-3.5" />
                        {verifyMutation.isPending
                          ? 'Signing & Verifying ML-DSA-65…'
                          : `Sign & Verify Valid Payment (${easyAmountInput || '0'} ${tokenSymbol})`}
                      </button>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <button
                          type="button"
                          onClick={() => handleRunEasySimulation('tamper-amount')}
                          disabled={verifyMutation.isPending}
                          className="py-2.5 px-3 border border-[#C81E3A] bg-[#C81E3A]/5 text-[#C81E3A] hover:bg-[#C81E3A] hover:text-white font-mono text-[10px] uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                        >
                          <ShieldOff className="w-3.5 h-3.5 shrink-0" />
                          Test Tampered Amount
                        </button>

                        <button
                          type="button"
                          onClick={() => handleRunEasySimulation('corrupt-signature')}
                          disabled={verifyMutation.isPending}
                          className="py-2.5 px-3 border border-[#C92A2A] bg-[#C92A2A]/5 text-[#C92A2A] hover:bg-[#C92A2A] hover:text-white font-mono text-[10px] uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                        >
                          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                          Test Invalid Sig
                        </button>

                        <button
                          type="button"
                          onClick={handleReplayLastPayment}
                          disabled={verifyMutation.isPending || !lastSubmittedEnvelope}
                          title={
                            lastSubmittedEnvelope
                              ? 'Resubmit the exact same signed payment envelope to verify nonce replay protection'
                              : 'Submit a valid payment first to verify nonce replay protection'
                          }
                          className="py-2.5 px-3 border border-[#B45309] bg-[#B45309]/5 text-[#B45309] hover:bg-[#B45309] hover:text-white font-mono text-[10px] uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <Repeat className="w-3.5 h-3.5 shrink-0" />
                          Test Replay Block
                        </button>
                      </div>
                    </div>

                    {lastSignMeta ? (
                      <div className="p-2.5 bg-[#F7F5F0] border border-[#141412]/10 font-mono text-[11px] text-[#5F5E56] flex flex-wrap items-center justify-between gap-2">
                        <span>
                          {lastSignMeta.tamperMode === 'replay'
                            ? 'Replayed identical signed envelope (same nonce)'
                            : `Signed real ${lastSignMeta.signatureBytes.toLocaleString()}-byte ML-DSA-65 signature in ${lastSignMeta.signMs}ms`}
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowRawEnvelope((v) => !v)}
                          className="inline-flex items-center gap-1 text-[#2B59C3] hover:underline cursor-pointer"
                        >
                          {showRawEnvelope ? 'Hide Raw Proof JSON' : 'Inspect Raw Proof JSON'}
                          {showRawEnvelope ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    ) : null}

                    {showRawEnvelope && envelopeText ? (
                      <pre className="p-3 bg-[#0D0E0D] text-[#F4F1EA] font-mono text-[10px] max-h-56 overflow-auto rounded-[2px]">
                        {envelopeText}
                      </pre>
                    ) : null}
                  </div>
                )}

                {parseError ? (
                  <ErrorAlert
                    title="Simulation Blocked"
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
                  <HumanizedVerdictCard
                    error={rejection.message}
                    code={rejection.code}
                    layer="PQC_VERIFIER"
                    extraHexProof={envelopeText || undefined}
                  />
                ) : null}
              </LedgerCard>
            </div>
          ) : (
            <>
              {/* Advanced Mode: Agent CLI Signer Helper */}
              <PqcDarkCard className="p-5 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-widest text-[#B8F229] flex items-center gap-1.5">
                      <Terminal className="w-3.5 h-3.5" />
                      Step 1 · Sign a Real ML-DSA-65 Payment Envelope Locally
                    </div>
                    <p className="text-xs text-[#9C9A91] mt-1">
                      Run one of the commands below in your terminal using{' '}
                      <code>.qrygent-local/agent-01.mldsa-key.json</code>, then paste the printed
                      JSON envelope below.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] uppercase">
                    {(
                      [
                        { id: 'valid', label: 'Valid Payment' },
                        { id: 'tamper-amount', label: 'Tamper Amount' },
                        { id: 'corrupt-sig', label: 'Corrupt Sig' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setCliMode(tab.id)}
                        className={`px-2.5 py-1.5 border cursor-pointer transition-colors ${cliMode === tab.id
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

                <div className="relative">
                  <pre className="p-3 pr-24 bg-[#151714] border border-[#262924] font-mono text-[11px] text-[#F4F1EA] overflow-x-auto select-all whitespace-pre-wrap break-all">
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
              </PqcDarkCard>

              {/* Manual Raw Envelope Form */}
              <LedgerCard className="p-6 space-y-4">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#141412]/10">
                  <h2 className="font-mono text-xs uppercase tracking-wider font-semibold text-[#141412] flex items-center gap-2">
                    <FileCode2 className="w-4 h-4" />
                    Submit Signed ML-DSA-65 Envelope
                  </h2>
                  <span className="font-mono text-[10px] text-[#56595C]">Protocol v1 · FIPS 204</span>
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
                      rows={10}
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
                    <HumanizedVerdictCard
                      error={rejection.message}
                      code={rejection.code}
                      layer="PQC_VERIFIER"
                      extraHexProof={envelopeText || undefined}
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
            </>
          )}
        </div>

        {/* Verification & Attestation Receipt Inspector */}
        <PqcDarkCard className="lg:col-span-5 p-6 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#262924]">
              <span className="font-mono text-[10px] uppercase tracking-widest text-[#B8F229]">
                Live Security Verdict &amp; Proof
              </span>
              <span className="font-mono text-[10px] text-[#9C9A91]">
                {onChainTxHash
                  ? 'SETTLED'
                  : verifiedReceipt
                    ? 'ATTESTED'
                    : rejection
                      ? 'BLOCKED'
                      : 'AWAITING TEST'}
              </span>
            </div>

            {verifiedReceipt ? (
              <div className="space-y-3 font-mono text-xs">
                <div className="p-3 bg-[#B8F229]/12 border border-[#B8F229]/40 space-y-1">
                  <div className="flex items-center gap-2 text-[#B8F229] font-semibold">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>APPROVED BY QUANTUM VERIFIER</span>
                  </div>
                  <p className="font-sans text-[11px] text-[#D8D6CE] leading-relaxed">
                    The AI bot&apos;s real 3,309-byte ML-DSA-65 signature matched its registered
                    public key with zero tampering. A short-lived EIP-712 pass was issued for{' '}
                    <code>QrygentVault</code>.
                  </p>
                </div>

                {lastArenaScenarioId === 'prompt-recipient-swap' ? (
                  <div className="p-3 bg-[#C81E3A]/15 border border-[#C81E3A]/50 space-y-1.5">
                    <div className="flex items-center gap-2 text-[#fca5a5] font-semibold">
                      <ShieldAlert className="w-4 h-4 shrink-0" />
                      <span>LAYER 2 DEFENSE: ROGUE RECIPIENT BLOCKED ON-CHAIN</span>
                    </div>
                    <p className="font-sans text-[11px] text-[#F4F1EA] leading-relaxed">
                      Even though the prompt-injected agent signed with its genuine ML-DSA-65 key,{' '}
                      <code>QrygentVault.sol</code> independently enforces your allowlist on-chain
                      and reverts <code>0x0000…dEaD</code> with{' '}
                      <code>RecipientNotAllowed()</code> before a single token moves.
                    </p>
                  </div>
                ) : null}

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
                  <div className="py-2 flex justify-between gap-2">
                    <dt className="text-[#9C9A91]">Attestation Deadline</dt>
                    <dd className="text-[#F4F1EA]">
                      {formatUtcTimestamp(verifiedReceipt.attestation.deadline)}
                    </dd>
                  </div>
                  <div className="py-2 flex justify-between gap-2">
                    <dt className="text-[#9C9A91]">One-Time Nonce</dt>
                    <dd className="text-[#F4F1EA]">
                      {truncateHex(verifiedReceipt.attestation.nonce, 10, 6)}
                    </dd>
                  </div>
                </dl>

                {onChainError ? (
                  <HumanizedVerdictCard
                    error={onChainError}
                    layer="SMART_CONTRACT"
                    extraHexProof={verifiedReceipt.attestation.signature}
                  />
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

                <button
                  type="button"
                  onClick={handleExportAuditProof}
                  className="w-full py-2 px-3 border border-[#2F332C] bg-[#151714] text-[#D8D6CE] hover:border-[#B8F229] hover:text-[#B8F229] font-mono text-[11px] uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  {exportedAuditNotice ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#B8F229]" />
                      Audit Proof JSON Downloaded
                    </>
                  ) : (
                    <>
                      <Download className="w-3.5 h-3.5" />
                      Export Cryptographic Audit Proof (.json)
                    </>
                  )}
                </button>
              </div>
            ) : rejection ? (
              <div className="space-y-3 text-xs">
                <div className="p-3.5 bg-[#C81E3A]/15 border border-[#C81E3A]/50 space-y-1.5">
                  <div className="flex items-center gap-2 text-[#fca5a5] font-mono font-semibold">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>BLOCKED FAIL-CLOSED: {rejection.code}</span>
                  </div>
                  <p className="text-[#F4F1EA] leading-relaxed">
                    {rejection.code === 'INVALID_SIGNATURE'
                      ? 'Attack defeated! The ML-DSA-65 signature mathematically did not match the payment payload. Either the amount/recipient was tampered with after signing or the signature was forged.'
                      : rejection.code === 'NONCE_ALREADY_USED'
                        ? 'Replay attack defeated! This exact payment nonce was already used, so Qrygent refused to authorize it twice.'
                        : rejection.code === 'REVOKED_KEY'
                          ? 'Kill-switch enforced! This agent key was revoked by the owner and can no longer authorize payments.'
                          : rejection.message}
                  </p>
                </div>
                <div className="font-mono text-[11px] text-[#9C9A91]">
                  Payload Integrity:{' '}
                  <span className="text-[#f87171] uppercase">
                    {rejection.integrityStatus === 'tampered_or_invalid'
                      ? 'Tampered or Invalid Signature'
                      : 'Rejected Before Attestation'}
                  </span>
                </div>
                <p className="font-mono text-[10px] text-[#7D7B73]">
                  Zero EIP-712 attestation was issued. Incident logged in 06 · Security.
                </p>
                <button
                  type="button"
                  onClick={handleExportAuditProof}
                  className="w-full py-2 px-3 border border-[#2F332C] bg-[#151714] text-[#D8D6CE] hover:border-[#B8F229] hover:text-[#B8F229] font-mono text-[11px] uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  {exportedAuditNotice ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#B8F229]" />
                      Audit Proof JSON Downloaded
                    </>
                  ) : (
                    <>
                      <Download className="w-3.5 h-3.5" />
                      Export Rejection Audit Proof (.json)
                    </>
                  )}
                </button>
              </div>
            ) : (
              <div className="py-6 space-y-2.5 text-xs text-[#98A09E]">
                <p className="text-[#F4F3EE] font-medium">Awaiting Signed Payment Request</p>
                <p className="leading-relaxed">
                  Launch a scenario in the <strong>Prompt-Injection Arena</strong> or use{' '}
                  <strong>Interactive Signer</strong> on the left to inspect real ML-DSA-65
                  verification live and export a signed JSON audit proof.
                </p>
                <p className="text-[11px] text-[#7F8885] leading-relaxed">
                  Cryptographic receipts appear here only after live verification completes on{' '}
                  <code>POST /v1/payments/verify</code>.
                </p>
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-[#262924] font-mono text-[10px] text-[#7D7B73]">
            ML-DSA-65 (Agent Intent) → ECDSA EIP-712 (Verifier Pass) → QrygentVault (On-Chain Rules)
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

# Frontend Integration Requirements & Dependency Tracker

**Last updated:** 2026-11-30  
**Branch:** `feat/vercel-and-onchain-integration` (branched from `main` @ `f3f7c8d`)  
**Policy:** No silent mocking. Every unconfigured or unavailable external dependency renders an explicit, actionable state in the UI and is tracked below.

## Integration Status Matrix

| Dependency | Required Information / Artifact | Responsible Party | Status | Affected Frontend Surfaces |
|---|---|---|---|---|
| **Target EVM Testnet (QDay Aevum)** | Verified `VITE_CHAIN_ID=44005`, `VITE_RPC_URL=https://rpc-test.qday.info`, `VITE_EXPLORER_URL=https://explorer-test.qday.info`, native `tQDAY` (18 dec) | Smart Contract / Blockchain Lead | **Ready (Deployed & Verified)** | Wallet chain validation, network switcher, explorer links |
| **Test Token (ERC-20)** | Verified `VITE_TOKEN_ADDRESS` (`tUSD8`) read dynamically via `ERC20_ABI` (`symbol`, `decimals`, `balanceOf`, `allowance`, `approve`) | Smart Contract / Blockchain Lead | **Ready (Wired)** | Wallet balance, ERC-20 approve, Vault deposits |
| **Vault Smart Contract (`QrygentVault.sol`)** | Deployed on Chain `44005` at `0x22e3cf5439069d808db3fbda773a42afdc641656`; frozen ABI `QRYGENT_VAULT_ABI` (`FROZEN_V1_1`) matching 5-field EIP-712 `PaymentAttestation` byte-for-byte | Smart Contract / Blockchain Lead | **Ready (Deployed & Fully Wired)** | Overview balances & activity, Vault deposit/withdraw, Mandate create/revoke & live list, Payment `executePayment` & history, Security Layer 2 feed |
| **PQC Verifier API (Core & Serverless)** | Implemented in `pqc-service/` + Vercel `api/v1.ts` (`@noble/post-quantum` FIPS 204 `ml_dsa65` + `viem` EIP-712 signer + Upstash Redis REST persistence) | Product / Frontend / PQC Lead | **Ready (Implemented & Wired)** | Live `/v1/health`, Payment Authorization Inspector (`POST /v1/payments/verify`) |
| **Agent & ML-DSA Key Registry** | Owner EIP-191 signed `GET/POST /v1/agents*` (register, rotate, revoke) backed by local JSON or Upstash Redis | Product / Frontend / PQC Lead | **Ready (Implemented & Wired)** | Agents & PQC Identity page, Mandate live registered-agent selector |
| **PQC Verifier Security Audit Log** | `GET /v1/security/events` recording off-chain rejections & key lifecycle events | Product / Frontend / PQC Lead | **Ready (Implemented & Wired)** | Overview recent security events, Security Layer 1 feed |
| **Cryptographic Benchmarks** | Measured ML-DSA-65 vs. ECDSA dataset (`docs/BENCHMARKS.md`, `pqc-service/benchmarks/latest.json`, `GET /v1/benchmarks`, bundled in Vercel) | Product / Frontend / PQC Lead | **Ready (Measured & Wired)** | Cryptographic Benchmarks page |
| **Payment Submission Flow (ADR-007)** | Direct connected-wallet submission via `wagmi` `writeContractAsync` to `QrygentVault.executePayment(req, att, verifierSig)` | Shared (Product/PQC + Contract Lead) | **Ready (Wired in PaymentsPage)** | Final on-chain execution step in Payment Authorization Inspector |
| **Wallet Connection** | Injected EIP-6963 browser wallets + optional Reown / WalletConnect QR (`VITE_WALLET_CONNECT_PROJECT_ID` / `WALLET_CONNECT_PROJECT_ID`) | Shared | **Ready** | AppShell wallet connect, Settings, Owner EIP-191 signing & on-chain writes |

## Deployed QDay Aevum Testnet Reference (`contracts/broadcast/DeployQrygent.s.sol/44005/run-latest.json`)

- **Chain ID:** `44005` (`0xabe5`)
- **QrygentVault Address:** `0x22e3cf5439069d808db3fbda773a42afdc641656`
- **Deploy Tx:** `0x5b2208951e00c08dde3441f855bf925aef3649d03886e64d9165cc6e9727a491`
- **Initial Owner:** `0x7dC2F19035404dAECAA2b80d5CBe51B74C7F72F9`
- **Initial Verifier Signer:** `0x06291EfD362f0ab430f86caE37Df463315a5C55f`
- *(Ensure `VERIFIER_ATTESTATION_PRIVATE_KEY` in `pqc-service/.env` / Vercel corresponds to `verifierSigner`, or rotate `setVerifierSigner(newVerifier)` from the owner wallet.)*

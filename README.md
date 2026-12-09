# Qrygent

**Post-quantum authorization infrastructure for autonomous payments.**

Qrygent enables autonomous AI and software agents to initiate ERC-20 payments using **ML-DSA-65** (NIST FIPS 204) cryptographic intent signatures while a Solidity vault contract independently enforces spending limits, recipient allowlists, expiry, revocation, and replay protection on-chain.

> **MVP Product:** **Qrygent Vault** — deployed on **QDay Aevum Testnet (`chainId: 44005`)**.
>
> **New here? Start with the [User Flow & End-to-End Testing Guide](docs/USER_FLOW_AND_TESTING.md)** — plain-English walkthrough covering MetaMask + `tUSD8` setup, Wallet vs. Vault balances, the 5-step payment flow, and real ML-DSA-65 negative security tests.

---

## Important Security Disclosure

Qrygent Vault uses a **hybrid authorization architecture** and does **not** perform native ML-DSA verification inside the EVM contract:

1. An agent constructs a canonical, ABI-encoded payment request (`keccak256(abi.encode(...))`) and signs it off-chain with **ML-DSA-65**.
2. The off-chain `pqc-service` verifies the ML-DSA-65 signature, registered key status, freshness, and per-agent replay nonce.
3. Only on success, a restricted ECDSA verifier key issues a short-lived **EIP-712 `PaymentAttestation`** (capped at 120s TTL and bounded by the request deadline).
4. `QrygentVault` validates the EIP-712 attestation signer and **independently enforces** all financial mandate constraints (approved recipients, per-payment cap, aggregate budget, expiry, revocation, and replay protection) before transferring tokens.

This design is **not** a trustless on-chain post-quantum verifier and **not** a claim that the entire stack is quantum-proof end-to-end. The verifier attestation key is a bounded trust assumption—it can only attest to payments within owner-configured mandates and can **never** withdraw funds or modify mandates.

---

## QDay Aevum Testnet Deployment (`44005`)

| Component | Address / Endpoint |
|---|---|
| **Network** | QDay Aevum Testnet (`Chain ID: 44005`) |
| **RPC** | `https://rpc-test.qday.info` |
| **Explorer** | `https://explorer-test.qday.info` |
| **Gas Token** | `tQDAY` |
| **Test Stablecoin (`tUSD8`)** | [`0x456569838f1d43009A91ebA4263147Afd7233483`](https://explorer-test.qday.info/address/0x456569838f1d43009A91ebA4263147Afd7233483) |
| **QrygentVault** | [`0x22e3CF5439069D808dB3FbDA773A42AfDc641656`](https://explorer-test.qday.info/address/0x22e3CF5439069D808dB3FbDA773A42AfDc641656) |
| **QrygentVaultFactory** | [`0x1b86c8c2F24f748302edc6fe8f53A161F7c4cFF0`](https://explorer-test.qday.info/address/0x1b86c8c2F24f748302edc6fe8f53A161F7c4cFF0) |
| **Owner** | `0x7dC2F19035404dAECAA2b80d5CBe51B74C7F72F9` |
| **Verifier Signer** | `0x06291EfD362f0ab430f86caE37Df463315a5C55f` |

### Verified On-Chain Transactions (QDay Aevum Explorer)

| Action | Transaction Hash |
|---|---|
| **`QrygentVault` Deployment** | [`0x5b220895…9727a491`](https://explorer-test.qday.info/tx/0x5b2208951e00c08dde3441f855bf925aef3649d03886e64d9165cc6e9727a491) |
| **`QrygentVault` On-Chain Deposit** | [`0x9bb7f095…9c3351ab`](https://explorer-test.qday.info/tx/0x9bb7f095c307f6e73db2b2cf1429038e308bd1975066c8381858948e9c3351ab) |
| **`QrygentVaultFactory` Deployment** | [`0xc7bde530…9e5a61b4`](https://explorer-test.qday.info/tx/0xc7bde530ca7c811070126476619ab3d05ee91897226f75a17b91b5869e5a61b4) |
| **Personal Vault Created via Factory** | [`0xc0199153…7c8d6176`](https://explorer-test.qday.info/tx/0xc01991536c6d342f643a292798e4dd5b86e1128eb6763815d27b37047c8d6176) |
| **Second Personal Vault Created via Factory** | [`0x17993677…4548d16`](https://explorer-test.qday.info/tx/0x179936772a0ff8b0edadc21a275a3fd867ef4e64747a64a9fbe3adb4f4548d16) |

### 2-Minute Judge Demo Script

1. **Connect & Auto-Add Network:** Open `/app`, click **+ Add QDay Aevum (44005)** in the sidebar to auto-configure QDay Aevum Testnet (`tQDAY`) in MetaMask/Rabby, then click **Connect EVM Wallet**.
2. **Deploy Your Own Vault (1-Click):** Go to **02 Vault & Spending Rules** (`/app/vault`), click **Create My Vault (1-Click)** via `QrygentVaultFactory`, and deposit `tUSD8` (`approve` + `deposit`).
3. **Register ML-DSA-65 Agent Key:** Go to **03 Agent ID Cards** (`/app/agents`), generate a test ML-DSA-65 keypair (`1,952`-byte public key), and register it with an owner EIP-191 wallet signature.
4. **Create Spending Mandate:** Go to **AI Spending Rules** (`/app/mandates`) and create an on-chain mandate with an approved recipient, per-payment cap, aggregate budget, and expiry.
5. **Sign, Verify & Settle (Plus Attack Test):** Go to **04 Payment Inspector** (`/app/payments`), sign a canonical payment request with ML-DSA-65, verify via `pqc-service` (`/v1/payments/verify`) to obtain the EIP-712 `PaymentAttestation`, and execute `QrygentVault.executePayment()` on QDay Aevum. Then replay the same nonce or tamper with the amount/recipient to observe fail-closed rejection.

> Testnet assets (`tQDAY`, `tUSD8`) have no real-world value.

---

## Architecture Overview

```text
┌─────────────────────┐       EIP-191 / tx         ┌─────────────────────┐
│ React + TypeScript  │ ─────────────────────────► │   QrygentVault      │
│ Owner Dashboard     │                            │  (Solidity / EVM)   │
└──────────┬──────────┘                            └──────────▲──────────┘
           │                                                  │
           │ register / verify / inspect                      │ executePayment(req, att, sig)
           ▼                                                  │
┌─────────────────────┐     ML-DSA-65 signed req   ┌──────────┴──────────┐
│   Agent CLI / SDK   │ ─────────────────────────► │    pqc-service      │
│  (Local Key Custody)│                            │ ML-DSA-65 + EIP-712 │
└─────────────────────┘                            └─────────────────────┘
```

### Repository Layout

```text
Qrygent/
├── contracts/                # Foundry + Solidity (QrygentVault, tests, deploy script)
├── pqc-service/              # Off-chain ML-DSA-65 verifier, EIP-712 signer, CLI & benchmarks
├── frontend/                 # React + TypeScript + Tailwind + wagmi/viem dashboard
├── docs/                     # PRD, Architecture, API spec, Security model, ADRs, Test vectors
├── .env.example              # Root environment template
├── CONTRIBUTING.md
├── LICENSE                   # Apache-2.0
└── README.md
```

---

## Key Components

### 1. `contracts/` — `QrygentVault` (Solidity `^0.8.24`)
- **Ownership & Custody:** `Ownable2Step`, `ReentrancyGuard`, `SafeERC20`, per-token `vaultBalances`, fee-on-transfer-aware `deposit()`, owner-only `withdraw()`, and `recoverExcessToken()` for directly transferred tokens.
- **Mandates:** `createMandate()`, `updateMandate()`, and `revokeMandate()` enforcing `agentId`, `token`, recipient allowlists, `maxPerPayment`, `totalBudget`, `spent`, and `expiry`.
- **Execution & Replay Protection:** `executePayment(req, att, verifierSig)` validates `block.chainid`, `address(this)`, request & attestation deadlines (`att.deadline <= req.deadline`), non-zero per-agent nonces (`usedNonces[agentId][nonce]`), `usedDigests[requestDigest]`, EIP-712 `PaymentAttestation` signature, and all mandate rules before transferring tokens.
- **Cross-Language Parity:** `computeRequestDigest()` matches `pqc-service/src/protocol/canonical.ts` and `docs/CANONICAL_TEST_VECTOR.json`.

### 2. `pqc-service/` — Off-Chain ML-DSA-65 Verifier (Node + TypeScript)
- **Post-Quantum Cryptography:** `@noble/post-quantum` (`ml_dsa65`, NIST FIPS 204) enforcing exact `1,952`-byte public keys and `3,309`-byte signatures.
- **EIP-712 Bridge:** `viem` ECDSA signer issuing `PaymentAttestation` typed data with configurable short TTL (`MAX_ATTESTATION_TTL_SECONDS=120`).
- **Owner-Authenticated Key Registry:** `POST /v1/agents/register`, `/rotate`, and `/revoke` verified via owner EVM wallet EIP-191 personal signatures.
- **API Endpoints:**
  - `GET /v1/health`
  - `POST /v1/payments/verify`
  - `GET /v1/agents`, `POST /v1/agents/register`, `POST /v1/agents/:agentId/rotate`, `POST /v1/agents/:agentId/revoke`
  - `GET /v1/security/events`
  - `GET /v1/benchmarks` (serves `pqc-service/benchmarks/latest.json`)

### 3. `frontend/` — Owner Control & Observability Dashboard
- **Stack:** React 19, TypeScript, Tailwind CSS v4, `wagmi` + `viem`, React Router, TanStack Query.
- **Wallet Support:** Injected EIP-6963 browser wallets + optional WalletConnect / Reown (`WALLET_CONNECT_PROJECT_ID`).
- **Pages:** Overview, Vault (`approve` + `deposit` / `withdraw`), Agents & ML-DSA, Mandates, Payments, Security (Layer 1 PQC Verifier + Layer 2 Smart Contract), Benchmarks, and Settings/Diagnostics.

---

## Getting Started

### Prerequisites
- Node.js `>= 20`
- Foundry (`forge`, `cast`) for `contracts/`

### 1. Environment Configuration
Copy `.env.example` to `.env` at the repo root and `pqc-service/.env.example` to `pqc-service/.env`:

```bash
cp .env.example .env
cp pqc-service/.env.example pqc-service/.env
```

- **Root `.env`:** Set `VITE_CHAIN_ID`, `VITE_RPC_URL`, `VITE_EXPLORER_URL`, `VITE_TOKEN_ADDRESS`, `VITE_VAULT_ADDRESS`, `VITE_PQC_SERVICE_BASE_URL`, and optionally `WALLET_CONNECT_PROJECT_ID` (unprefixed so Vite does not expose it in `VITE_*`).
- **`pqc-service/.env`:** Set `VERIFIER_ATTESTATION_PRIVATE_KEY` (dedicated testnet verifier key), `EXPECTED_CHAIN_ID`, and `EXPECTED_VAULT_ADDRESS`.

> Never commit `.env`, `pqc-service/.env`, private keys, or seed phrases.

### 2. Run `pqc-service`
```bash
npm --prefix pqc-service install
npm --prefix pqc-service run dev
```

### 3. Run `frontend`
```bash
npm --prefix frontend install
npm --prefix frontend run dev
```

### 4. Run Agent Simulator CLI (Optional)
```bash
npm --prefix pqc-service run agent:cli
```

---

## Testing & Verification

### Smart Contracts (`contracts/`)
```bash
cd contracts
forge fmt --check
forge build
forge test --fuzz-runs 10000
forge coverage
```
- **Suite:** 35 tests passing (25 unit/security tests in `QrygentVault.t.sol`, 9 edge/fuzz tests in `QrygentVaultEdgeAndInvariant.t.sol` with 10,000 fuzz runs, and 1 stateful invariant suite with 256 runs / 128,000 calls / 0 reverts).
- **Coverage (`src/QrygentVault.sol`):** 100.00% lines (`122/122`), 100.00% functions (`14/14`).

### PQC Verifier Service (`pqc-service/`)
```bash
npm --prefix pqc-service run typecheck
npm --prefix pqc-service test
npm --prefix pqc-service run bench
```
- **Suite:** 9/9 unit & HTTP integration tests passing.

### Frontend (`frontend/`)
```bash
npm --prefix frontend run typecheck
npm --prefix frontend run build
```

---

## Documentation
- [**User Flow & End-to-End Testing Guide**](docs/USER_FLOW_AND_TESTING.md) *(Start here to use & test the app)*
- [Vercel + Upstash Deployment Guide](docs/DEPLOYMENT_VERCEL.md)
- [PRD](docs/PRD.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Protocol & API Spec](docs/API.md)
- [Security Model & Threat Register](docs/SECURITY.md)
- [Benchmarks](docs/BENCHMARKS.md)
- [Canonical Test Vector](docs/CANONICAL_TEST_VECTOR.json)
- [Architecture Decisions (ADRs)](docs/DECISIONS.md)
- [Frontend Integration Requirements](docs/FRONTEND_INTEGRATION_REQUIREMENTS.md)

## License
Licensed under the Apache License, Version 2.0. See [LICENSE](LICENSE).

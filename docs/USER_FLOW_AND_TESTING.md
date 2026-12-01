# Qrygent Vault — User Flow & End-to-End Testing Guide

This guide explains how **Qrygent Vault** works in plain English, why your **Connected Wallet** and **Vault Contract** show different real on-chain balances, and how to test every part of the system end-to-end—including real **ML-DSA-65 (NIST FIPS 204)** post-quantum signatures, **EIP-712** verifier attestations, and **QDay Aevum Testnet (`Chain ID: 44005`)** smart contract enforcement.

---

## 1. How Qrygent Vault Works (Plain English)

Qrygent lets you give an autonomous AI or software agent a **strict spending allowance** without handing over your wallet's private key:

1. **You deposit testnet tokens (`tUSD8`)** into the `QrygentVault` smart contract.
2. **Your agent generates an ML-DSA-65 post-quantum keypair locally** (its private key stays on its machine and never enters the browser). You register only its 1,952-byte **public key**.
3. **You create an on-chain Mandate** defining exact guardrails for that agent:
   - Which recipient address(es) it is allowed to pay
   - Maximum amount per single payment
   - Total aggregate budget
   - Expiration date & instant kill-switch revocation
4. **When the agent wants to pay**, it signs a canonical payment request with **ML-DSA-65**.
5. **Two independent security layers validate the payment:**
   - **Layer 1 (`pqc-service`, off-chain):** Verifies the ML-DSA-65 signature, active key status, freshness, and replay nonce. Only if valid, it signs a short-lived **EIP-712 `PaymentAttestation`** (max 120s TTL).
   - **Layer 2 (`QrygentVault`, on-chain Solidity):** Verifies the EIP-712 attestation signer and **independently enforces** recipient allowlists, per-payment caps, total budget, expiry, revocation, and nonce replay before transferring `tUSD8`.

> **Honest Security Disclosure:** Qrygent uses a **hybrid 2-stage architecture**—it does **not** perform native ML-DSA verification inside EVM bytecode. The off-chain verifier key is a bounded trust assumption: it can only attest to payments inside owner-configured mandates and can **never** withdraw vault funds or modify mandates.

---

## 2. Understanding Your Balances (100% Live On-Chain Data)

Qrygent **never displays fake or mocked balances**. Every number in the dashboard is read live from **QDay Aevum Testnet (`44005`)** via `https://rpc-test.qday.info`.

There are **two completely separate token balances**:

| Label in Dashboard | What It Actually Reads On-Chain | Example |
|---|---|---|
| **In Your Connected Wallet** (Overview right card, Vault, Left Sidebar) | `tUSD8.balanceOf(yourWallet)` and native `tQDAY` gas balance | `5 tUSD8` + `1 tQDAY` |
| **Deposited Inside Vault Contract** (Overview left card, Vault) | `QrygentVault.vaultBalances(tUSD8)` — tokens already locked inside `0x22e3...1656` for agent payments | `1 tUSD8` |

> **Why might your MetaMask show `5 tUSD8` while the Vault card shows `1 tUSD8`?**
> Because `5 tUSD8` is sitting in your personal MetaMask address, whereas `1 tUSD8` is the real balance already deposited inside the deployed `QrygentVault` contract (`0x22e3CF5439069D808dB3FbDA773A42AfDc641656`). Once the vault owner deposits more `tUSD8`, the Vault balance increases and the wallet balance decreases by that exact amount.

### Important Note on Contract Ownership (`owner()`)

The currently deployed `QrygentVault` (`0x22e3CF5439069D808dB3FbDA773A42AfDc641656`) has:
- **Contract Owner (`owner()`):** `0x7dC2F19035404dAECAA2b80d5CBe51B74C7F72F9`
- **Authorized Verifier (`verifierSigner()`):** `0x06291EfD362f0ab430f86caE37Df463315a5C55f`

Look at the **Vault** page banner after connecting MetaMask:
- **Owner-only on-chain actions:** `deposit`, `withdraw`, `createMandate`, `updateMandate`, `revokeMandate`, and `setVerifierSigner` can **only** be executed by `owner()`. If you connect a different wallet, the dashboard displays an explicit read-only warning so you never waste gas on a reverting transaction.
- **Anyone can:** Inspect all live balances/mandates/payments, generate and register ML-DSA-65 agent keys in `pqc-service`, test ML-DSA-65 signature verification & negative tampering attacks, and submit `executePayment` once a valid EIP-712 attestation is issued.
- **Want full owner permissions with your own wallet?** Either ask the current owner (`0x7dC2...72F9`) to transfer ownership via `transferOwnership(yourAddress)` + `acceptOwnership()`, or deploy your own `QrygentVault` instance from `contracts/` and update `VITE_VAULT_ADDRESS` in root `.env`.

---

## 3. One-Time Setup

### A. Add QDay Aevum Testnet to MetaMask

In MetaMask → **Networks** → **Add a custom network**:

| Field | Value |
|---|---|
| **Network name** | `QDay Aevum Testnet` |
| **Default RPC URL** | `https://rpc-test.qday.info` |
| **Chain ID** | `44005` |
| **Currency symbol** | `tQDAY` |
| **Block explorer URL** | `https://explorer-test.qday.info` |

Get free testnet gas (`tQDAY`) and test tokens from the QDay faucet: `https://faucet.qday.info`.

### B. Import `tUSD8` Token in MetaMask

In MetaMask on **QDay Aevum Testnet** → **Tokens** → **Import tokens** → **Custom token**:

| Field | Value |
|---|---|
| **Token contract address** | `0x456569838f1d43009A91ebA4263147Afd7233483` |
| **Token symbol** | `tUSD8` |
| **Token decimal** | `6` |

> **Why does MetaMask show `$0.00` at the top?** Because testnet tokens (`tQDAY`, `tUSD8`) have no real-world USD market price. Your real token amounts appear in the **Tokens** list (`tQDAY` and `tUSD8`) and inside the Qrygent dashboard.

### C. Configure Environment Variables

1. **Root `.env`** (for the React frontend — public values only):
   ```bash
   cp .env.example .env
   ```
   ```env
   VITE_CHAIN_ID=44005
   VITE_CHAIN_NAME=QDay Aevum Testnet
   VITE_RPC_URL=https://rpc-test.qday.info
   VITE_EXPLORER_URL=https://explorer-test.qday.info
   VITE_TOKEN_ADDRESS=0x456569838f1d43009A91ebA4263147Afd7233483
   VITE_TOKEN_SYMBOL=tUSD8
   VITE_VAULT_ADDRESS=0x22e3cf5439069d808db3fbda773a42afdc641656
   VITE_PQC_SERVICE_BASE_URL=http://127.0.0.1:8000
   ```

2. **`pqc-service/.env`** (for the off-chain ML-DSA-65 verifier & EIP-712 attestation signer):
   ```bash
   cp pqc-service/.env.example pqc-service/.env
   ```
   ```env
   PORT=8000
   HOST=127.0.0.1
   CORS_ALLOWED_ORIGIN=http://localhost:5173
   EXPECTED_CHAIN_ID=44005
   EXPECTED_VAULT_ADDRESS=0x22e3cf5439069d808db3fbda773a42afdc641656
   MAX_ATTESTATION_TTL_SECONDS=120
   VERIFIER_ATTESTATION_PRIVATE_KEY=0x<dedicated-testnet-verifier-private-key>
   ```
   > **Important:** For `QrygentVault.executePayment` to accept the EIP-712 attestation on-chain, the address derived from `VERIFIER_ATTESTATION_PRIVATE_KEY` must match `QrygentVault.verifierSigner()` (`0x06291EfD362f0ab430f86caE37Df463315a5C55f`), or the vault owner must call `setVerifierSigner(newVerifierAddress)` on-chain. **Never commit `.env` or `pqc-service/.env` to Git.**

### D. Start Both Services Locally

Open two terminals in the repository root:

```bash
# Terminal 1 — Off-chain ML-DSA-65 Verifier (http://127.0.0.1:8000)
npm --prefix pqc-service run start

# Terminal 2 — Frontend Owner Dashboard (http://localhost:5173)
npm --prefix frontend run dev
```

Confirm both are green in the left dark sidebar of `http://localhost:5173`:
- **PQC Verifier:** `HEALTHY`
- **Top bar:** `Target Chain 44005`

---

## 4. End-to-End Happy-Path Walkthrough (5 Steps)

Follow the live **5-Step Guided Flow** banner on the **01 Overview** page:

### Step 1 · Connect Your EVM Wallet
1. Click **Connect EVM Wallet** in the left sidebar.
2. Approve MetaMask and make sure you are on **QDay Aevum Testnet (`Chain 44005`)**. If you are on another network, click the red **Switch Network** button.
3. Verify your real live `tUSD8` and `tQDAY` balances appear immediately in the sidebar and on **01 Overview**.

### Step 2 · Fund the Vault (`02 Vault`)
*(Requires connecting the contract `owner()` wallet.)*
1. Go to **02 Vault**.
2. Enter an amount of `tUSD8` (e.g., `1`) under **Deposit Testnet Token**.
3. Click **Approve & Deposit** — MetaMask prompts for two transactions if allowance is low:
   - `tUSD8.approve(vault, amount)`
   - `QrygentVault.deposit(tUSD8, amount)`
4. Confirm the **Vault Deposited Balance** increases immediately and the transaction link opens cleanly on `https://explorer-test.qday.info`.

### Step 3 · Generate & Register an Agent's ML-DSA-65 Key (`03 Agents & ML-DSA`)

**Option A — Easy Mode (1 Click in Browser, No Terminal Needed):**
1. Go to **03 Agents & ML-DSA**.
2. Keep or edit the **AI Bot Display Name** (e.g., `Demo Treasury AI Bot`) and click **1-Click Create & Register AI Agent**.
3. The app generates a **100% real NIST FIPS 204 ML-DSA-65 keypair** (`1,952`-byte public key) inside ephemeral browser memory (never written to disk, wiped on refresh) and asks MetaMask for 1 gasless EIP-191 ownership signature.
4. Your agent immediately appears in the live registry and is ready for 1-click signing on **05 Payments**!

**Option B — Advanced / Production CLI Mode (Zero Browser Private Keys):**
1. Click **Copy Command** in the dark panel (or run in your terminal):
   ```bash
   npm --prefix pqc-service run agent:cli -- keygen
   ```
2. This creates a real **NIST FIPS 204 ML-DSA-65** keypair and saves the private key safely to `.qrygent-local/agent-01.mldsa-key.json` (gitignored). The terminal prints **only public metadata**:
   - `agentId` (`0x...`, 66 chars)
   - `keyId` (`0x...`, 66 chars)
   - `publicKeyHex` (1,952 bytes)
3. Paste those three values into **Register Public Key**, give the agent a name, and click **Sign & Register ML-DSA-65 Key** + approve MetaMask.

### Step 4 · Create an On-Chain Spending Mandate (`04 Mandates`)
*(Requires connecting the contract `owner()` wallet.)*
1. Go to **04 Mandates**.
2. Paste the exact `agentId` from Step 3 into **Authorized Agent ID**.
3. Add an approved recipient address (e.g., a second test wallet address you control) and click **Add**.
4. Set guardrails, for example:
   - **Max / Payment:** `0.5` (`500000` base units)
   - **Aggregate Budget:** `1` (`1000000` base units)
   - **Expiry:** a future date/time
5. Click **Create Mandate On-Chain** and confirm in MetaMask.
6. The new mandate appears in **Active & Historical Mandates** with its `mandateId` (`0x...`), utilization bar, and instant **Revoke Mandate** kill switch.

### Step 5 · Sign, Verify & Execute a Real Payment (`05 Payments`)

**Option A — Easy Mode (1-Click Real ML-DSA-65 Simulator):**
1. Go to **05 Payments** (Easy Mode is selected by default).
2. Confirm your Test AI Agent is selected (or click **1-Click Create & Register Test AI Agent** inline if you skipped Step 3).
3. Enter a human amount (e.g. `0.1` `tUSD8`) and recipient address, then click:
   - **Sign & Verify Valid Payment** → signs a real `3,309`-byte ML-DSA-65 signature in browser memory, sends it to `POST /v1/payments/verify`, lights up Stages 1–5, and shows the real EIP-712 attestation receipt (click **Inspect Raw Proof JSON** to view the exact signed JSON).
   - **Hack: Tamper Amount** / **Hack: Corrupt Sig** / **Hack: Replay Same Tx** → watch Layer 1 block every attack fail-closed in real time!
4. When a valid EIP-712 attestation is issued (requires `VERIFIER_ATTESTATION_PRIVATE_KEY` in `pqc-service/.env`) and an active on-chain mandate matches, click **Execute Authorized Payment On-Chain** and confirm in MetaMask.

**Option B — Advanced CLI / Raw JSON Mode:**
1. Switch to **Advanced CLI / Raw JSON** on **05 Payments**.
2. Copy the pre-filled `agent:cli -- sign` command and run it in your terminal. Example:
   ```bash
   npm --prefix pqc-service run agent:cli -- sign \
     --chain-id 44005 \
     --vault 0x22e3cf5439069d808db3fbda773a42afdc641656 \
     --token 0x456569838f1d43009A91ebA4263147Afd7233483 \
     --mandate-id <YOUR_MANDATE_ID> \
     --recipient <APPROVED_RECIPIENT_0x> \
     --amount 100000
   ```
3. Paste the printed JSON envelope into **Submit Signed ML-DSA-65 Envelope**, click **Verify Signature & Request EIP-712 Attestation**, then click **Execute Authorized Payment On-Chain**.

---

## 5. Security & Negative Tests (Proving Fail-Closed Protection)

You can verify both security layers directly from the UI and terminal—every test below must **fail closed**:

| # | Attack / Negative Test | How to Trigger | Expected Result |
|---|---|---|---|
| **1** | **Tampered Payment Amount** | On **05 Payments**, click the **Tamper Amount (Negative Test)** tab (`--tamper-amount 999999999`), run the CLI command, paste JSON, and click Verify. | **Layer 1 Rejects:** `INVALID_SIGNATURE` · Payload Integrity: `Tampered or Invalid Signature`. Zero EIP-712 attestation issued. Logged on **06 Security**. |
| **2** | **Corrupted ML-DSA-65 Signature** | On **05 Payments**, click **Corrupt Sig (Negative Test)** (`--corrupt-signature`), run CLI, paste JSON, and click Verify. | **Layer 1 Rejects:** `INVALID_SIGNATURE`. Zero attestation issued. |
| **3** | **Replay Attack (Same Nonce)** | Paste the **exact same** previously verified JSON envelope again and click Verify. | **Layer 1 Rejects:** `NONCE_ALREADY_USED`. Even if bypassed, **Layer 2** rejects via `usedNonces[agentId][nonce]`. |
| **4** | **Revoked Agent Key** | On **03 Agents & ML-DSA**, click **Revoke Active Key** and sign in MetaMask. Then run `agent:cli -- sign` with that old keyfile and submit on **05 Payments**. | **Layer 1 Rejects:** `REVOKED_KEY`. |
| **5** | **Private Key Paste Guardrail** | On **03 Agents & ML-DSA**, paste `-----BEGIN PRIVATE KEY-----` into the public key box and submit. | **Blocked Client-Side:** `Refused: never paste private key material into the browser.` |
| **6** | **Mandate Cap / Budget / Recipient Violation** | Sign a payment exceeding `maxPerPayment`, exceeding `remainingBudget`, or targeting an unapproved recipient (or revoke the mandate on **04 Mandates** first), verify, and submit on-chain. | **Layer 2 Reverts On-Chain:** `QrygentVault` reverts before any token leaves the vault. |

After running tests 1–4, open **06 Security** to view the live **Layer 1 · PQC Verifier Rejections** audit log alongside **Layer 2 · On-Chain Contract Enforcement** live contract telemetry.

---

## 6. Generating Real ML-DSA-65 Benchmarks (`07 Benchmarks`)

If **07 Benchmarks** says no dataset is loaded yet, generate real measured timings on your own hardware:

```bash
npm --prefix pqc-service run bench
```

This runs real `@noble/post-quantum` ML-DSA-65 keygen, sign, verify, and EIP-712 attestation iterations and saves the results to `pqc-service/benchmarks/latest.json`. Refresh **07 Benchmarks** in the browser to inspect your measured latency, throughput, and exact byte sizes (`1,952 B` pubkey / `3,309 B` signature).

---

## 7. Automated Test Suites

Run the automated test suites across all three modules to verify protocol parity, cryptographic verification, smart contract invariants, and frontend guardrails:

### Smart Contracts (`contracts/`)
```bash
cd contracts
forge fmt --check
forge build
forge test --fuzz-runs 10000
```
- Covers unit tests, fuzz tests, invariant tests, and cross-language digest parity against `docs/CANONICAL_TEST_VECTOR.json`.

### Off-Chain PQC Verifier (`pqc-service/`)
```bash
npm --prefix pqc-service run typecheck
npm --prefix pqc-service test
npm --prefix pqc-service run build
```
- Runs real ML-DSA-65 signing/verification, canonical digest parity, HTTP API integration tests, fail-closed tamper/replay/revocation checks, and Upstash store tests (`11/11` tests).

### Frontend Dashboard (`frontend/`)
```bash
npm --prefix frontend run typecheck
npm --prefix frontend test
npm --prefix frontend run build
```
- Runs unit and component tests covering base-unit math, environment validation, PQC verifier client schema enforcement, real browser ML-DSA-65 parity against `docs/CANONICAL_TEST_VECTOR.json`, mandate form validation, private-key paste blocking, and honest unconfigured/security states (`23/23` tests).

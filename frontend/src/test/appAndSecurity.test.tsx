import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { WagmiProvider } from 'wagmi';
import { wagmiConfig } from '../config/wagmi';
import { App } from '../App';

function renderAtRoute(route: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[route]}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>
    </WagmiProvider>,
  );
}

describe('Qrygent Landing Page & Interactive Protocol Walkthrough', () => {
  it('renders editorial landing page at / with interactive 3-scenario authorization sandbox and honest hybrid disclosure', async () => {
    const user = userEvent.setup();
    renderAtRoute('/');

    expect(
      screen.getByRole('heading', {
        name: /Give AI agents a safe allowance/i,
      }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Interactive Protocol Walkthrough/i)).toBeInTheDocument();
    expect(screen.getByText(/SETTLED ON-CHAIN/i)).toBeInTheDocument();
    expect(screen.getByText(/Hybrid Trust Architecture/i)).toBeInTheDocument();

    // Switch to Prompt-Injection scenario
    await user.click(screen.getByRole('tab', { name: /Prompt Injection/i }));
    expect(screen.getByText(/revert RecipientNotAllowed\(\)/i)).toBeInTheDocument();
    expect(screen.getByText(/BLOCKED ON-CHAIN/i)).toBeInTheDocument();

    // Switch to Over-Budget Loop scenario
    await user.click(screen.getByRole('tab', { name: /Over-Budget Loop/i }));
    expect(screen.getByText(/revert PaymentLimitExceeded\(\)/i)).toBeInTheDocument();
  });
});

describe('Qrygent Live App (/app) honest integration states & security representation', () => {
  it('renders /app Overview with 3-step live setup bar, honest unconfigured states, testnet disclosure, and hybrid trust model', async () => {
    renderAtRoute('/app');

    expect(
      screen.getByRole('heading', { name: /Vault & Authorization Overview/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/3-Step Live Setup Bar/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Testnet Only · No Real Value/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Vault Contract Unconfigured/i)).toBeInTheDocument();
    expect(screen.getByText(/Hybrid Trust Disclosure/i)).toBeInTheDocument();
    expect(screen.getByText(/7-Stage Hybrid Authorization Architecture/i)).toBeInTheDocument();
  });

  it('guides the user without auto-navigating, updates sub-targets live, minimizes, exits, and reopens', async () => {
    const user = userEvent.setup();
    window.localStorage.clear();
    renderAtRoute('/app');

    expect(screen.getByLabelText(/Interactive setup tutorial/i)).toBeInTheDocument();
    expect(screen.getByText(/Step 1\/7 · Wallet/i)).toBeInTheDocument();

    // Skip to Step 2 (Your Vault) -> when no factory is configured, user can click Next Step (3)
    await user.click(screen.getByRole('button', { name: /^Skip$/i }));
    expect(await screen.findByText(/Step 2\/7 · Your Vault/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Next Step \(3\)/i }));
    expect(await screen.findByText(/Step 3\/7 · Deposit tUSD8/i)).toBeInTheDocument();

    // Does NOT auto-navigate: directs the user to click Vault & Spending Rules in sidebar
    expect(screen.getByText(/Go to Vault Custody/i)).toBeInTheDocument();
    await user.click(screen.getAllByRole('link', { name: /Vault & Spending Rules/i })[0]!);

    // Once user navigates, spotlights Deposit Amount -> then shifts to Submit Deposit when typed
    expect(await screen.findByText(/Enter Deposit Amount/i)).toBeInTheDocument();
    const vaultAmountInput = await screen.findByLabelText(/Deposit Amount/i);
    await user.type(vaultAmountInput, '1');
    expect(
      await screen.findByRole('heading', { name: /Approve & Deposit Test Tokens/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/SUBMIT DEPOSIT/i)).toBeInTheDocument();

    // Minimize into pill
    await user.click(screen.getByRole('button', { name: /Minimize setup guide/i }));
    const pillButton = await screen.findByRole('button', { name: /Setup Guide 3\/7/i });

    // Re-expand and exit
    await user.click(pillButton);
    const exitButton = await screen.findByRole('button', { name: /Exit setup guide/i });
    await user.click(exitButton);
    expect(screen.queryByLabelText(/Interactive setup tutorial/i)).not.toBeInTheDocument();

    // Reopen from top bar button
    await user.click(screen.getByRole('button', { name: /^Setup Guide$/i }));
    expect(await screen.findByLabelText(/Interactive setup tutorial/i)).toBeInTheDocument();
  });

  it('separates PQC Verifier rejections from Smart Contract enforcement on /app/security', async () => {
    renderAtRoute('/app/security');

    expect(
      screen.getByRole('heading', { name: /Security & PQC Monitoring/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Layer 1 · PQC Verifier Rejections/i)).toBeInTheDocument();
    expect(screen.getByText(/Layer 2 · On-Chain Contract Enforcement/i)).toBeInTheDocument();
    expect(screen.getByText('INVALID_SIGNATURE')).toBeInTheDocument();
    expect(screen.getByText('NONCE_ALREADY_USED')).toBeInTheDocument();
  });

  it('shows honest unavailable state on /app/benchmarks instead of inventing numbers', async () => {
    renderAtRoute('/app/benchmarks');

    expect(
      screen.getByRole('heading', { name: /Cryptographic Benchmarks/i }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/No Measured PQC Benchmark Dataset Loaded Yet/i),
    ).toBeInTheDocument();
  });

  it('renders Prompt-Injection Arena on /app/payments and switches between attack scenarios and Interactive Signer', async () => {
    const user = userEvent.setup();
    renderAtRoute('/app/payments');

    expect(
      screen.getByRole('heading', { name: /Watch Qrygent Defeat a Hijacked AI Agent in Real Time/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/HIDDEN PDF PROMPT INJECTION/i)).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: /Man-in-the-Middle Amount Inflation/i }),
    );
    expect(screen.getByText(/INTERCEPTED PAYLOAD MUTATION/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Interactive Signer/i }));
    expect(
      screen.getByRole('heading', { name: /Sign & Verify an Agent Payment/i }),
    ).toBeInTheDocument();
  });

  it('displays startup environment diagnostics and wallet state on /app/settings', async () => {
    renderAtRoute('/app/settings');

    expect(
      screen.getByRole('heading', { name: /Settings & Configuration/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('VITE_CHAIN_ID')).toBeInTheDocument();
    expect(screen.getByText('VITE_VAULT_ADDRESS')).toBeInTheDocument();
    expect(screen.getByText('VITE_PQC_SERVICE_BASE_URL')).toBeInTheDocument();
    expect(screen.getByText(/Disconnected/i)).toBeInTheDocument();
  });
});

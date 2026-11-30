import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { WagmiProvider } from 'wagmi';
import { wagmiConfig } from '../config/wagmi';
import { MandatesPage } from '../pages/MandatesPage';
import { AgentsPqcPage } from '../pages/AgentsPqcPage';

function renderWithProviders(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={qc}>
        <MemoryRouter>{ui}</MemoryRouter>
      </QueryClientProvider>
    </WagmiProvider>,
  );
}

describe('Mandate creation form validation', () => {
  it('blocks submission with clear errors when per-payment cap exceeds aggregate budget', async () => {
    const user = userEvent.setup();
    renderWithProviders(<MandatesPage />);

    fireEvent.change(screen.getByLabelText(/Authorized Agent ID/i), {
      target: { value: `0x${'ab'.repeat(32)}` },
    });
    fireEvent.change(screen.getByLabelText(/Approved Recipients Allowlist/i), {
      target: { value: '0x1111111111111111111111111111111111111111' },
    });
    await user.click(screen.getByRole('button', { name: /Add/i }));

    fireEvent.change(screen.getByLabelText(/Max \/ Payment/i), { target: { value: '500' } });
    fireEvent.change(screen.getByLabelText(/Aggregate Budget/i), { target: { value: '200' } });
    fireEvent.change(screen.getByLabelText(/Expiry Date/i), {
      target: { value: '2030-01-01T12:00' },
    });

    await user.click(screen.getByRole('button', { name: /Validate Mandate Policy/i }));

    expect(
      screen.getByText(/Maximum amount per payment cannot exceed the aggregate spending budget/i),
    ).toBeInTheDocument();
  });

  it('encodes valid mandate policy into exact uint256 base units while keeping contract blocker explicit', async () => {
    const user = userEvent.setup();
    renderWithProviders(<MandatesPage />);

    fireEvent.change(screen.getByLabelText(/Authorized Agent ID/i), {
      target: { value: `0x${'cd'.repeat(32)}` },
    });
    fireEvent.change(screen.getByLabelText(/Approved Recipients Allowlist/i), {
      target: { value: '0x1111111111111111111111111111111111111111' },
    });
    await user.click(screen.getByRole('button', { name: /Add/i }));

    fireEvent.change(screen.getByLabelText(/Max \/ Payment/i), { target: { value: '250' } });
    fireEvent.change(screen.getByLabelText(/Aggregate Budget/i), { target: { value: '3000' } });
    fireEvent.change(screen.getByLabelText(/Expiry Date/i), {
      target: { value: '2030-01-01T12:00' },
    });

    await user.click(screen.getByRole('button', { name: /Validate Mandate Policy/i }));

    expect(screen.getByText(/maxPerPayment \(uint256\): 250000000/i)).toBeInTheDocument();
    expect(screen.getByText(/aggregateBudget \(uint256\): 3000000000/i)).toBeInTheDocument();
    expect(screen.getByText(/On-chain submission is disabled until/i)).toBeInTheDocument();
  });
});

describe('Agents & ML-DSA-65 public key registration guardrails', () => {
  it('refuses private key material pasted into the public key field', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AgentsPqcPage />);

    fireEvent.change(screen.getByLabelText(/Agent Label/i), {
      target: { value: 'Treasury Agent' },
    });
    fireEvent.change(screen.getByLabelText(/Agent ID/i), {
      target: { value: `0x${'aa'.repeat(32)}` },
    });
    fireEvent.change(screen.getByLabelText(/Key ID/i), {
      target: { value: `0x${'bb'.repeat(32)}` },
    });
    fireEvent.change(screen.getByLabelText(/ML-DSA-65 Public Key/i), {
      target: { value: '-----BEGIN PRIVATE KEY-----' + 'A'.repeat(70) },
    });
    await user.click(screen.getByRole('button', { name: /Sign & Register ML-DSA-65 Key/i }));

    expect(screen.getByText(/never paste private key material/i)).toBeInTheDocument();
  });
});

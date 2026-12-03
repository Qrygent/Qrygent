import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

interface RouteMeta {
  title: string;
  description: string;
}

const DEFAULT_META: RouteMeta = {
  title: 'Qrygent — Post-Quantum Payment Vault for AI Agents',
  description:
    'Give AI agents a safe allowance, never your whole wallet. Programmable EVM payment vault pairing NIST FIPS 204 ML-DSA-65 agent identities with independent on-chain spending rules on QDay Aevum.',
};

const ROUTE_META: Array<{ match: (path: string) => boolean; meta: RouteMeta }> = [
  {
    match: (p) => p === '/' || p === '',
    meta: DEFAULT_META,
  },
  {
    match: (p) => p === '/app' || p === '/app/',
    meta: {
      title: 'Command Overview · Qrygent Vault',
      description:
        'Live QDay Aevum vault and wallet balances, interactive setup guide, and hybrid post-quantum authorization pipeline.',
    },
  },
  {
    match: (p) => p.startsWith('/app/mandates'),
    meta: {
      title: 'AI Spending Rules · Qrygent Vault',
      description:
        'Create and manage on-chain AI spending mandates with recipient allowlists, per-payment caps, aggregate budgets, and instant revocation.',
    },
  },
  {
    match: (p) => p.startsWith('/app/vault'),
    meta: {
      title: 'Vault Custody & Spending Rules · Qrygent Vault',
      description:
        'Deposit and withdraw tUSD8 test tokens in QrygentVault and configure strict on-chain AI agent spending mandates.',
    },
  },
  {
    match: (p) => p.startsWith('/app/agents'),
    meta: {
      title: 'Agent ID Cards (ML-DSA-65) · Qrygent Vault',
      description:
        'Register, rotate, and revoke NIST FIPS 204 ML-DSA-65 post-quantum public keys for autonomous payment agents.',
    },
  },
  {
    match: (p) => p.startsWith('/app/payments'),
    meta: {
      title: 'Payment Inspector · Qrygent Vault',
      description:
        'Sign and verify real ML-DSA-65 payment envelopes, test tamper and replay protection, and execute verified transfers on QrygentVault.',
    },
  },
  {
    match: (p) => p.startsWith('/app/benchmarks'),
    meta: {
      title: 'NIST FIPS 204 Benchmarks · Qrygent Vault',
      description:
        'Inspect measured ML-DSA-65 keygen, signing, verification latency, and cryptographic payload byte-size benchmarks.',
    },
  },
  {
    match: (p) => p.startsWith('/app/security'),
    meta: {
      title: 'Security & Benchmarks · Qrygent Vault',
      description:
        'Monitor off-chain ML-DSA-65 verifier rejections and on-chain smart contract enforcement events in real time.',
    },
  },
  {
    match: (p) => p.startsWith('/app/settings'),
    meta: {
      title: 'System Diagnostics · Qrygent Vault',
      description:
        'Inspect QDay Aevum Testnet (Chain 44005) wallet status, contract endpoints, and live PQC verification service health.',
    },
  },
];

export function useRouteMetaAndScroll() {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    const entry = ROUTE_META.find((r) => r.match(pathname));
    const meta = entry?.meta ?? DEFAULT_META;

    document.title = meta.title;

    const descEl = document.querySelector('meta[name="description"]');
    if (descEl) {
      descEl.setAttribute('content', meta.description);
    }

    const ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) {
      ogTitle.setAttribute('content', meta.title);
    }

    const ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc) {
      ogDesc.setAttribute('content', meta.description);
    }

    const twTitle = document.querySelector('meta[name="twitter:title"]');
    if (twTitle) {
      twTitle.setAttribute('content', meta.title);
    }

    const twDesc = document.querySelector('meta[name="twitter:description"]');
    if (twDesc) {
      twDesc.setAttribute('content', meta.description);
    }

    if (!hash) {
      try {
        window.scrollTo({ top: 0, behavior: 'auto' });
      } catch {
        // Non-browser test environments (e.g. jsdom)
      }
    }
  }, [pathname, hash]);
}

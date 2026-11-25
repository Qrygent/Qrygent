import { createConfig, http, injected } from 'wagmi';
import { walletConnect } from 'wagmi/connectors';
import { defineChain, type Chain } from 'viem';
import { envConfig } from './env';
import { targetChain } from './chain';

/**
 * Sentinel placeholder chain used ONLY so wagmi can mount wallet connectors
 * when VITE_CHAIN_ID / VITE_RPC_URL are not yet configured.
 * All write/read actions check envConfig.capabilities.hasChainConfig first and refuse
 * to operate against this unconfigured placeholder.
 */
const unconfiguredSentinelChain: Chain = defineChain({
  id: 0,
  name: 'Unconfigured Network',
  nativeCurrency: { name: 'None', symbol: 'NONE', decimals: 18 },
  rpcUrls: { default: { http: ['http://127.0.0.1:0'] } },
  testnet: true,
});

const activeChain = targetChain ?? unconfiguredSentinelChain;

const connectors = [
  injected({ shimDisconnect: true }),
  ...(envConfig.walletConnectProjectId
    ? [
        walletConnect({
          projectId: envConfig.walletConnectProjectId,
          showQrModal: true,
          metadata: {
            name: 'Qrygent Vault',
            description: 'Post-quantum authorization infrastructure for autonomous payments',
            url: typeof window !== 'undefined' ? window.location.origin : 'https://qrygent.local',
            icons: [],
          },
        }),
      ]
    : []),
];

export const wagmiConfig = createConfig({
  chains: [activeChain],
  connectors,
  transports: {
    [activeChain.id]: http(envConfig.rpcUrl ?? undefined),
  },
  multiInjectedProviderDiscovery: true,
});

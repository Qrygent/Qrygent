import { defineChain, toHex, type Chain } from 'viem';
import { envConfig, type QrygentEnvConfig } from './env';

/**
 * Constructs the target EVM testnet chain strictly from verified environment variables.
 * Per docs/ARCHITECTURE.md §9, chain IDs, RPC URLs, and explorers are NEVER hardcoded.
 */
export function buildTargetChain(config: QrygentEnvConfig = envConfig): Chain | null {
  if (!config.capabilities.hasChainConfig || !config.chainId || !config.rpcUrl) {
    return null;
  }

  const isQdayAevum = config.chainId === 44005;

  return defineChain({
    id: config.chainId,
    name: isQdayAevum ? 'QDay Aevum Testnet' : `Configured Testnet (${config.chainId})`,
    nativeCurrency: isQdayAevum
      ? { name: 'QDay Testnet Gas', symbol: 'tQDAY', decimals: 18 }
      : { name: 'Testnet Gas Token', symbol: 'ETH', decimals: 18 },
    rpcUrls: {
      default: {
        http: [config.rpcUrl],
      },
    },
    ...(config.explorerUrl
      ? {
          blockExplorers: {
            default: {
              name: isQdayAevum ? 'QDay Aevum Explorer' : 'Testnet Explorer',
              url: config.explorerUrl,
            },
          },
        }
      : {}),
    testnet: true,
  });
}

export const targetChain = buildTargetChain(envConfig);

export function buildExplorerTxUrl(txHash: string, explorerUrl = envConfig.explorerUrl): string | null {
  if (!explorerUrl) return null;
  return `${explorerUrl}/tx/${txHash}`;
}

export function buildExplorerAddressUrl(
  address: string,
  explorerUrl = envConfig.explorerUrl,
): string | null {
  if (!explorerUrl) return null;
  return `${explorerUrl}/address/${address}`;
}

export async function addTargetChainToWallet(
  config: QrygentEnvConfig = envConfig,
): Promise<{ ok: boolean; message: string }> {
  const chain = buildTargetChain(config);
  if (!chain || !config.rpcUrl) {
    return { ok: false, message: 'Target testnet chain is not configured in .env.' };
  }
  const eth = (
    window as unknown as {
      ethereum?: { request?: (args: { method: string; params?: unknown[] }) => Promise<unknown> };
    }
  ).ethereum;
  if (!eth?.request) {
    return { ok: false, message: 'No injected EVM wallet (e.g., MetaMask or Rabby) detected.' };
  }

  try {
    await eth.request({
      method: 'wallet_addEthereumChain',
      params: [
        {
          chainId: toHex(chain.id),
          chainName: chain.name,
          nativeCurrency: chain.nativeCurrency,
          rpcUrls: [config.rpcUrl],
          ...(config.explorerUrl ? { blockExplorerUrls: [config.explorerUrl] } : {}),
        },
      ],
    });
    return { ok: true, message: `Added & switched to ${chain.name} (${chain.id}).` };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Wallet rejected adding the network.';
    return { ok: false, message: msg };
  }
}

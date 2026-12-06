import { useSyncExternalStore } from 'react';
import { getAddress, isAddress, type Address } from 'viem';
import { envConfig } from '../../config/env';

const STORAGE_KEY_PREFIX = 'qrygent.activeVault';
const listeners = new Set<() => void>();

function storageKey(): string {
  return `${STORAGE_KEY_PREFIX}.${envConfig.chainId ?? 'default'}`;
}

function readStoredVaultOverride(): Address | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(storageKey());
    if (raw && isAddress(raw)) {
      return getAddress(raw);
    }
  } catch {
    // Ignore storage read failures
  }
  return null;
}

let activeVaultOverride: Address | null = readStoredVaultOverride();

function notifyListeners() {
  for (const listener of listeners) {
    listener();
  }
}

export function getActiveVaultAddress(): Address | null {
  return activeVaultOverride ?? envConfig.vaultAddress;
}

export function getActiveVaultSource(): 'user_factory' | 'env_default' | 'unset' {
  if (activeVaultOverride) return 'user_factory';
  if (envConfig.vaultAddress) return 'env_default';
  return 'unset';
}

export function setActiveVaultAddress(nextAddress: Address | null) {
  const normalized = nextAddress && isAddress(nextAddress) ? getAddress(nextAddress) : null;
  activeVaultOverride = normalized;

  if (typeof window !== 'undefined') {
    try {
      if (normalized) {
        window.localStorage.setItem(storageKey(), normalized);
      } else {
        window.localStorage.removeItem(storageKey());
      }
    } catch {
      // Ignore storage write failures
    }
  }

  notifyListeners();
}

export function subscribeActiveVault(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useActiveVaultAddress(): Address | null {
  return useSyncExternalStore(subscribeActiveVault, getActiveVaultAddress);
}

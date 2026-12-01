/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const isTest = mode === 'test';
  const envDir = isTest ? './src/test' : '..';
  const env = isTest ? {} : loadEnv(mode, '..', '');

  return {
    plugins: [react(), tailwindcss()],
    envDir,
    define: {
      __WALLET_CONNECT_PROJECT_ID__: JSON.stringify(env.WALLET_CONNECT_PROJECT_ID ?? ''),
    },
    server: {
      port: 5173,
      strictPort: false,
    },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./src/test/setup.ts'],
      css: true,
    },
  };
});

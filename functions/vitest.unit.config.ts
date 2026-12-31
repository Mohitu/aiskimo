import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

/** Unit tests that do not need the Firestore emulator (SSR, pure helpers). */
export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('../src', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    exclude: ['src/**/*.emulator.test.ts'],
    testTimeout: 10_000,
  },
});

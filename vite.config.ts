import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { cspPlugin } from './csp';

export default defineConfig({
  plugins: [svelte(), cspPlugin()],
  worker: {
    format: 'es',
  },
  optimizeDeps: {
    include: ['typescript'],
  },
  test: {
    coverage: {
      provider: 'v8',
      include: [
        'packages/core/src/modeling/**',
        'packages/core/src/compilation/**',
        'packages/core/src/execution/**',
        'packages/core/src/schemas/**',
        'packages/core/src/schema/**',
        'packages/core/src/analysis/**',
        'packages/core/src/comparison/**',
        'packages/convex/src/**',
      ],
      exclude: ['**/*.test.ts'],
      reporter: ['text-summary'],
      // Measured on 2026-11-08: statements 88.6, branches 88.8, functions 95.0, lines 88.6.
      // The limits sit a little below the measured values.
      thresholds: {
        statements: 85,
        branches: 85,
        functions: 92,
        lines: 85,
      },
    },
  },
});

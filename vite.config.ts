import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';

export default defineConfig({
  plugins: [svelte()],
  worker: {
    format: 'es',
  },
  optimizeDeps: {
    include: ['typescript'],
  },
  test: {
    coverage: {
      provider: 'v8',
      include: ['src/modeling/**', 'src/compilation/**', 'src/execution/**'],
      exclude: ['**/*.test.ts'],
      reporter: ['text-summary'],
      // Measured on 2026-11-07: statements 73.8, branches 82.7, functions 91.9, lines 73.8.
      // The limits sit a little below the measured values.
      thresholds: {
        statements: 70,
        branches: 79,
        functions: 88,
        lines: 70,
      },
    },
  },
});

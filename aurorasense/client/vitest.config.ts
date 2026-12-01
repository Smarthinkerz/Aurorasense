import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Component tests opt into a DOM per file with a `@vitest-environment happy-dom` comment.
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/__tests__/**', 'src/main.tsx', 'src/vite-env.d.ts'],
      reporter: ['text-summary', 'json-summary'],
      // Floors sit a few points under the 2026-12-01 baseline (after the paste panel tests); raise them as tests grow.
      thresholds: { statements: 55, branches: 65, functions: 58, lines: 55 },
    },
  },
});

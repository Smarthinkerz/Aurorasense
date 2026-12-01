import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    env: {
      DATABASE_URL: ':memory:',
      JWT_SECRET: 'test-secret-0123456789abcdef',
      NODE_ENV: 'test',
    },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/__tests__/**', 'src/index.ts'],
      reporter: ['text-summary', 'json-summary'],
      // Floors sit a few points under the 2026-12-01 baseline (after the realtime and tier tests); raise them as tests grow.
      thresholds: { statements: 90, branches: 73, functions: 90, lines: 91 },
    },
  },
});

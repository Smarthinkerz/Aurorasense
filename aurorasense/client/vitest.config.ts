import { createRequire } from 'node:module';
import path from 'node:path';
import { defineConfig } from 'vitest/config';

const dreiEsm = path.join(path.dirname(createRequire(import.meta.url).resolve('@react-three/drei')), 'index.js');

export default defineConfig({
  // Component tests opt into a DOM per file with a `@vitest-environment happy-dom` comment.
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    // Load drei through Vite (its ES build) so it shares the app's copy of three;
    // its CommonJS build pulls a second copy and instanceof checks fail.
    server: { deps: { inline: ['@react-three/drei'] } },
    alias: { '@react-three/drei': dreiEsm },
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

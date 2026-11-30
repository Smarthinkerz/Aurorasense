import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Component tests opt into a DOM per file with a `@vitest-environment happy-dom` comment.
  test: { environment: 'node', include: ['src/**/*.test.ts', 'src/**/*.test.tsx'] },
});

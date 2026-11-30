import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The first page load should not pull in three.js or Tone.js. Those modules
// must be reached only through dynamic import() from the entry routes.
const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f: string) => fs.readFileSync(path.join(src, f), 'utf-8');
const staticImports = (code: string) => [...code.matchAll(/^import\s[^;]*?from\s+'([^']+)'/gm)].map((m) => m[1]);

describe('entry bundle stays light', () => {
  it('App does not statically import Studio or Onboarding', () => {
    const imports = staticImports(read('App.tsx'));
    expect(imports).not.toContain('./pages/Studio');
    expect(imports).not.toContain('./pages/Onboarding');
    expect(read('App.tsx')).toMatch(/lazy\(\(\) => import\('\.\/pages\/Studio'\)\)/);
  });

  it('Landing loads the 3D hero lazily', () => {
    const imports = staticImports(read('pages/Landing.tsx'));
    expect(imports.some((i) => i.includes('three'))).toBe(false);
    expect(read('pages/Landing.tsx')).toContain("import('../three/SceneRoot')");
  });
});

import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Every page load used to fetch the Unbounded and Sora fonts from Google, which sent each
// visitor's address to a third party. The fonts are now bundled with the app.
const here = path.dirname(fileURLToPath(import.meta.url));
const clientRoot = path.resolve(here, '../..');
const require = createRequire(import.meta.url);
const read = (f: string) => fs.readFileSync(path.join(clientRoot, f), 'utf-8');

describe('fonts are self hosted', () => {
  it('index.html loads nothing from another host', () => {
    const html = read('index.html');
    expect(html).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com/);
    const external = [...html.matchAll(/(?:href|src)="(https?:)?\/\/[^"]+"/g)].map((m) => m[0]);
    expect(external).toEqual([]);
  });

  it('the entry imports every weight the styles use', () => {
    const main = read('src/main.tsx');
    for (const w of ['300', '400', '600']) expect(main).toContain(`import '@fontsource/unbounded/${w}.css';`);
    for (const w of ['300', '400', '500', '600']) expect(main).toContain(`import '@fontsource/sora/${w}.css';`);
  });

  it('the styles still name the bundled families', () => {
    const css = read('src/index.css');
    expect(css).toMatch(/--font-display:\s*"Unbounded"/);
    expect(css).toMatch(/--font-body:\s*"Sora"/);
  });

  it('the font packages resolve to local files', () => {
    for (const f of ['@fontsource/unbounded/400.css', '@fontsource/sora/400.css']) {
      const css = fs.readFileSync(require.resolve(f), 'utf-8');
      expect(css).toContain('@font-face');
      expect(css).not.toMatch(/https?:\/\//);
    }
  });
});

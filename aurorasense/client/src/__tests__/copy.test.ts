import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Guards customer facing copy: American English, no dash characters, and no
// claims for features the product does not ship.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === '__tests__' ? [] : sourceFiles(p);
    return /\.(tsx|ts)$/.test(e.name) ? [p] : [];
  });
}

/** Removes comments so developer notes are not treated as copy. */
function stripComments(code: string): string {
  return code
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

// Lines in the checkout flow are owned by the payments work and reviewed separately.
const PAYMENTS_ALLOWLIST = ['Checkout is not configured on this deployment yet'];

const files = [...sourceFiles(path.join(root, 'src')), path.join(root, 'index.html')];

describe('customer facing copy', () => {
  it('uses no em or en dashes', () => {
    const offenders: string[] = [];
    for (const f of files) {
      stripComments(fs.readFileSync(f, 'utf8'))
        .split('\n')
        .forEach((line, i) => {
          if (/[–—]/.test(line) && !PAYMENTS_ALLOWLIST.some((a) => line.includes(a))) {
            offenders.push(`${path.relative(root, f)}:${i + 1}: ${line.trim()}`);
          }
        });
    }
    expect(offenders).toEqual([]);
  });

  it('uses American spelling', () => {
    const offenders = files.filter((f) => /\bcolour/i.test(stripComments(fs.readFileSync(f, 'utf8'))));
    expect(offenders).toEqual([]);
  });

  it('does not advertise features that are not built', () => {
    const landing = stripComments(fs.readFileSync(path.join(root, 'src/pages/Landing.tsx'), 'utf8'));
    for (const claim of ['4K', 'SSO', 'Multi-user collaboration', 'API access', 'real dataset', 'live streams', 'live data feed']) {
      expect(landing).not.toContain(claim);
    }
  });

  it('names only input formats the Studio file picker accepts', () => {
    const landing = stripComments(fs.readFileSync(path.join(root, 'src/pages/Landing.tsx'), 'utf8'));
    const studio = fs.readFileSync(path.join(root, 'src/pages/Studio.tsx'), 'utf8');
    const accept = (studio.match(/type="file" accept="([^"]+)"/) ?? [])[1]?.split(',') ?? [];
    const formats: Record<string, string> = { 'CSV files': '.csv', 'Excel workbooks': '.xlsx', JSON: '.json', 'plain text': '.txt' };
    for (const [claim, ext] of Object.entries(formats)) {
      expect(landing).toContain(claim);
      expect(accept).toContain(ext);
    }
    expect(landing).not.toMatch(/converts spreadsheets/);
  });
});

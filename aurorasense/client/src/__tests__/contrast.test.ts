import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Text colors must meet WCAG AA (4.5:1 for normal text) on every background the app uses.
// The tokens are read from index.css so a change there is checked here.
const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f: string) => fs.readFileSync(path.join(src, f), 'utf-8');
const css = read('index.css');

function token(name: string): string {
  const m = css.match(new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})`));
  if (!m) throw new Error(`Missing color token ${name}`);
  return m[1];
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('color contrast', () => {
  const backgrounds = ['night', 'panel', 'panel-2'];
  const textColors = ['ink', 'dim', 'aurora', 'violet', 'magenta'];

  for (const fg of textColors) {
    it(`${fg} text meets AA on every background`, () => {
      for (const bg of backgrounds) {
        expect(contrast(token(fg), token(bg)), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
      }
    });
  }

  it('the contrast helper matches known values', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
  });

  it('does not fade text tokens with opacity, which drops them below AA', () => {
    // Faded dim text on the panel is under 3:1, so placeholders and labels use the full token.
    expect(css).not.toMatch(/(?:text|placeholder:text)-dim\/\d+/);
    for (const page of ['Studio.tsx', 'Landing.tsx', 'Account.tsx', 'AuthPage.tsx', 'Onboarding.tsx']) {
      expect(read(`pages/${page}`), page).not.toMatch(/(?:text|placeholder:text)-(?:dim|ink)\/\d+/);
    }
  });

  it('keeps locked environments at full text color', () => {
    expect(read('pages/Studio.tsx')).not.toMatch(/!env\.available \? 'opacity-/);
  });
});

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Every sentence the server can send back (HTTP error bodies, validation messages,
// parser and live data errors) is read by customers in the app. This scans the
// server source for those sentences so new ones get the same checks.
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');

// Not customer copy: SQL in db.ts and the operator startup check in config.ts.
const SKIP_FILES = new Set(['db.ts', 'config.ts']);
// Payments wording waits for Fathi's decision (see AGENT_STATUS.md), and analytics
// event errors are only seen by the app's own event calls.
const SKIP_TEXT = /stripe|payments|webhook|Pro or Enterprise plan|^Event |event type/i;

const DASHES = /[‒–—―]/;
const BRITISH = /\b(colour|centre|visualis|personalis|organis|behaviour|analys(e|ing)|cancell(ed|ing))/i;
const JARGON =
  /\b(invalid|endpoint|parsed?|array|index(es)?|true or false|payload|null|undefined|stream request|exception|server error)\b/i;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : sourceFiles(path);
    return path.endsWith('.ts') ? [path] : [];
  });
}

const LITERAL = /'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g;

function customerSentences(): { file: string; text: string }[] {
  const found: { file: string; text: string }[] = [];
  for (const path of sourceFiles(SRC)) {
    const file = relative(SRC, path);
    if (SKIP_FILES.has(file)) continue;
    for (const m of readFileSync(path, 'utf8').matchAll(LITERAL)) {
      const text = m[1] ?? m[2] ?? m[3] ?? '';
      if (/^[A-Z]/.test(text) && text.includes(' ') && /[.?!]$/.test(text) && !SKIP_TEXT.test(text)) {
        found.push({ file, text });
      }
    }
  }
  return found;
}

describe('server messages customers read', () => {
  const sentences = customerSentences();

  it('finds the messages it is meant to check', () => {
    const texts = sentences.map((s) => s.text);
    expect(texts).toContain('Sign in to continue.');
    expect(texts).toContain('Live data could not start. Try again in a moment.');
    expect(texts).toContain('Paste some data first.');
    expect(sentences.length).toBeGreaterThan(60);
  });

  it('use plain American English with no dash characters or developer terms', () => {
    const problems = sentences
      .filter(({ text }) => DASHES.test(text) || BRITISH.test(text) || JARGON.test(text))
      .map(({ file, text }) => `${file}: ${text}`);
    expect(problems).toEqual([]);
  });
});

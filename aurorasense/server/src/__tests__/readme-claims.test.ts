import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { TIERS } from '../services/tiers.js';
import { ENVIRONMENTS } from '../services/synesthesia.js';

// The README is what people read before trying the app, so its plan and limits claims are
// checked against the code that enforces them. A change to either side fails here until
// both say the same thing.
const here = dirname(fileURLToPath(import.meta.url));
const appRoot = resolve(here, '../../..');
const readme = readFileSync(resolve(appRoot, 'README.md'), 'utf8');
const serverPkg = JSON.parse(readFileSync(resolve(appRoot, 'server/package.json'), 'utf8')) as { engines: { node: string } };

/** Cells of the README table row whose first cell matches the label. */
function tierRow(label: string): string[] {
  const tiers = readme.slice(readme.indexOf('## Tiers'));
  const line = tiers.split('\n').find((l) => (label ? l.startsWith(`| ${label} |`) : /^\|\s*\|/.test(l)));
  if (!line) throw new Error(`README tiers table has no "${label}" row`);
  return line.split('|').slice(2, -1).map((c) => c.trim());
}

describe('README claims match the code', () => {
  it('lists the plan prices the server charges', () => {
    const header = tierRow('');
    expect(header).toEqual([
      'Free',
      `Pro $${TIERS.pro.monthlyPriceUsd}/mo`,
      `Enterprise $${TIERS.enterprise.monthlyPriceUsd}/mo`,
    ]);
  });

  it('states the monthly upload limits the server enforces', () => {
    const limit = (n: number | null) => (n === null ? 'Unlimited' : `${n} / month`);
    expect(tierRow('Uploads')).toEqual([
      limit(TIERS.free.uploadsPerMonth),
      limit(TIERS.pro.uploadsPerMonth),
      limit(TIERS.enterprise.uploadsPerMonth),
    ]);
  });

  it('names the Free environments and the total the server offers', () => {
    const free = TIERS.free.environments;
    if (free === 'all') throw new Error('Free is expected to have a limited set of environments');
    const labels = free.map((id) => ENVIRONMENTS.find((e) => e.id === id)?.label);
    const [freeCell, proCell, entCell] = tierRow('Environments');
    expect(freeCell.split(',').map((s) => s.trim())).toEqual(labels);
    expect(proCell).toBe(`All ${ENVIRONMENTS.length}`);
    expect(entCell).toBe(`All ${ENVIRONMENTS.length}`);
    expect(readme).toContain(`React Three Fiber (${ENVIRONMENTS.length} environments)`);
  });

  it('marks live mode as paid only, as the server gates it', () => {
    const mark = (on: boolean) => (on ? '✓' : '—');
    expect(tierRow('Live mode (simulated feed)')).toEqual([
      mark(TIERS.free.realtime),
      mark(TIERS.pro.realtime),
      mark(TIERS.enterprise.realtime),
    ]);
  });

  it('asks for the Node version the server declares', () => {
    const min = serverPkg.engines.node.replace(/^>=\s*/, '').replace(/\.0$/, '');
    expect(readme).toContain(`Requires **Node >= ${min}**`);
  });
});

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { TIERS } from '../services/tiers.js';
import { ENVIRONMENTS, MAX_POINTS, defaultTraits, generateMapping, traitsFromAnswers } from '../services/synesthesia.js';
import { analyze } from '../services/parser.js';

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

  it('marks video capture as paid only and image export as available on every plan', () => {
    const mark = (on: boolean) => (on ? '✓' : '—');
    expect(tierRow('Video capture (WebM, or MP4 in Safari)')).toEqual([
      mark(TIERS.free.export4k),
      mark(TIERS.pro.export4k),
      mark(TIERS.enterprise.export4k),
    ]);
    expect(readme).toContain('PNG image export is available on every tier.');
  });

  it('caps a world at the number of points it states', () => {
    expect(readme).toContain(`Emits up to ${MAX_POINTS} \`SensoryPoint\`s`);
    const records = Array.from({ length: MAX_POINTS + 100 }, (_, i) => ({ step: String(i), value: String((i * 7) % 31) }));
    const parsed = analyze(records);
    const mapping = generateMapping({
      environment: 'datascape',
      columns: parsed.columns,
      rows: parsed.rows,
      traits: defaultTraits(),
      datasetId: 'd-readme',
      userId: 'u-readme',
    });
    expect(mapping.points).toHaveLength(MAX_POINTS);
  });

  it('describes a quiz with as many questions as the trait extraction reads', () => {
    // The last question the server reads sets contrast; one past it must change nothing.
    const base = Array.from({ length: 16 }, () => 1);
    const lastChanged = [...base];
    lastChanged[14] = 3;
    const pastLast = [...base];
    pastLast[15] = 3;
    expect(traitsFromAnswers(lastChanged)).not.toEqual(traitsFromAnswers(base));
    expect(traitsFromAnswers(pastLast)).toEqual(traitsFromAnswers(base));
    expect(readme).toContain('take the 15-question cognitive quiz');
  });
});

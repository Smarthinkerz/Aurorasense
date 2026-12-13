import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript helper shared with scripts/budget.mjs
import { BUDGETS, budgetProblems, chunkName, firstPageAssets } from '../../../scripts/budget-lib.mjs';

const html = `<!doctype html><html><head>
<link rel="icon" type="image/svg+xml" href="/favicon.svg" />
<script type="module" crossorigin src="/assets/index-QW1XFdlO.js"></script>
<link rel="modulepreload" crossorigin href="/assets/rolldown-runtime-XKyaHtl9.js">
<link rel="modulepreload" crossorigin href="/assets/vendor-react-I3ALC1rJ.js">
<link rel="stylesheet" crossorigin href="/assets/index-D4K8AuZS.css">
</head></html>`;

const healthy: Record<string, number> = {
  'assets/index-QW1XFdlO.js': 6_724,
  'assets/rolldown-runtime-XKyaHtl9.js': 460,
  'assets/vendor-react-I3ALC1rJ.js': 60_626,
  'assets/index-D4K8AuZS.css': 13_844,
  'assets/vendor-three-_bDPkHeq.js': 217_958,
  'assets/vendor-tone-CMPh7z9k.js': 61_233,
  'assets/Studio-FCYL9UtC.js': 20_283,
  'assets/Account-CYq0bPf_.js': 2_845,
};

describe('bundle budget helpers', () => {
  it('strips the content hash from asset names', () => {
    expect(chunkName('assets/vendor-three-_bDPkHeq.js')).toBe('vendor-three');
    expect(chunkName('assets/rolldown-runtime-XKyaHtl9.js')).toBe('rolldown-runtime');
    expect(chunkName('Studio-FCYL9UtC.js')).toBe('Studio');
    expect(chunkName('assets/index-D4K8AuZS.css')).toBe('index');
  });

  it('finds the entry script, preloads and stylesheet the first page loads', () => {
    expect(firstPageAssets(html)).toEqual([
      'assets/index-QW1XFdlO.js',
      'assets/rolldown-runtime-XKyaHtl9.js',
      'assets/vendor-react-I3ALC1rJ.js',
      'assets/index-D4K8AuZS.css',
    ]);
  });

  it('passes the sizes measured when the budgets were set', () => {
    expect(budgetProblems(healthy, firstPageAssets(html))).toEqual([]);
  });

  it('fails when a heavy chunk is pulled into the first page', () => {
    const page = [...firstPageAssets(html), 'assets/vendor-three-_bDPkHeq.js'];
    const problems = budgetProblems(healthy, page);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^first page downloads .* gzip, budget /);
  });

  it('fails when a named chunk or an unnamed chunk grows past its budget', () => {
    const grown = {
      ...healthy,
      'assets/vendor-three-_bDPkHeq.js': BUDGETS.chunks['vendor-three'] + 1,
      'assets/Account-CYq0bPf_.js': BUDGETS.otherChunk + 1,
    };
    const problems = budgetProblems(grown, firstPageAssets(html));
    expect(problems.some((p: string) => p.startsWith('chunk vendor-three '))).toBe(true);
    expect(problems.some((p: string) => p.startsWith('chunk Account '))).toBe(true);
  });

  it('fails when all JavaScript together goes over budget', () => {
    const many: Record<string, number> = { ...healthy };
    for (let i = 0; i < 20; i++) many[`assets/extra${i}-AAAAAAAA.js`] = 9_000;
    expect(budgetProblems(many, firstPageAssets(html)).some((p: string) => p.startsWith('all JavaScript is '))).toBe(true);
  });

  it('reports a first page asset that is missing from the build', () => {
    const { ['assets/vendor-react-I3ALC1rJ.js']: _gone, ...rest } = healthy;
    expect(budgetProblems(rest, firstPageAssets(html))).toContain('first page asset assets/vendor-react-I3ALC1rJ.js is missing from the build');
  });
});

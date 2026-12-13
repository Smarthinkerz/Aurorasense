// Pure helpers for scripts/budget.mjs, kept separate so they can be unit tested.

/**
 * Bundle size budgets, in gzip bytes. Set about 15 percent above the sizes measured on
 * 2026-12-13 so normal changes pass and a large regression (a new heavy dependency, a
 * vendor chunk pulled into the first page) fails. Raise a number on purpose, in review.
 */
export const BUDGETS = {
  // Everything the landing page downloads before it can render: entry script,
  // its preloaded chunks and the stylesheet.
  firstPage: 95_000,
  // All JavaScript the app can ever load.
  totalJs: 440_000,
  // Named chunks. Any other chunk falls under `otherChunk`.
  chunks: {
    'vendor-three': 250_000,
    'vendor-tone': 72_000,
    'vendor-react': 70_000,
    Studio: 24_000,
    index: 9_000,
  },
  otherChunk: 10_000,
};

/** "assets/vendor-three-_bDPkHeq.js" -> "vendor-three". Vite adds an 8 character hash. */
export function chunkName(file) {
  const base = file.split('/').pop() ?? file;
  return base.replace(/\.(js|css)$/, '').replace(/-[A-Za-z0-9_-]{8}$/, '');
}

/** Asset paths the built index.html loads up front (entry script, module preloads, stylesheets). */
export function firstPageAssets(html) {
  const found = [];
  const re = /<(?:script|link)\b[^>]*?(?:src|href)="\/?(assets\/[^"]+\.(?:js|css))"/g;
  for (const m of html.matchAll(re)) if (!found.includes(m[1])) found.push(m[1]);
  return found;
}

/**
 * Compares measured gzip sizes with the budgets.
 * `sizes` maps an asset path (assets/name-hash.js) to its gzip size in bytes.
 * Returns one readable line per budget that is exceeded.
 */
export function budgetProblems(sizes, firstPage, budgets = BUDGETS) {
  const problems = [];
  const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
  const firstTotal = firstPage.reduce((sum, f) => sum + (sizes[f] ?? 0), 0);
  for (const f of firstPage) if (!(f in sizes)) problems.push(`first page asset ${f} is missing from the build`);
  if (firstTotal > budgets.firstPage) {
    problems.push(`first page downloads ${kb(firstTotal)} gzip, budget ${kb(budgets.firstPage)}`);
  }
  let totalJs = 0;
  for (const [file, size] of Object.entries(sizes)) {
    if (!file.endsWith('.js')) continue;
    totalJs += size;
    const name = chunkName(file);
    const limit = budgets.chunks[name] ?? budgets.otherChunk;
    if (size > limit) problems.push(`chunk ${name} is ${kb(size)} gzip, budget ${kb(limit)}`);
  }
  if (totalJs > budgets.totalJs) problems.push(`all JavaScript is ${kb(totalJs)} gzip, budget ${kb(budgets.totalJs)}`);
  return problems;
}

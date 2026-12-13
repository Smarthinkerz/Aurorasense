// Bundle size budget for the production client build.
//
//   npm run build && npm run budget
//
// Measures every JavaScript and CSS file in client/dist/assets after gzip and fails when the
// first page, any chunk or all JavaScript together goes over the budgets in budget-lib.mjs.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { budgetProblems, chunkName, firstPageAssets } from './budget-lib.mjs';

const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'client/dist');

export function measure(distDir = dist) {
  const assetsDir = path.join(distDir, 'assets');
  const sizes = {};
  for (const name of fs.readdirSync(assetsDir)) {
    if (!/\.(js|css)$/.test(name)) continue;
    sizes[`assets/${name}`] = zlib.gzipSync(fs.readFileSync(path.join(assetsDir, name)), { level: 9 }).length;
  }
  const firstPage = firstPageAssets(fs.readFileSync(path.join(distDir, 'index.html'), 'utf8'));
  return { sizes, firstPage };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!fs.existsSync(path.join(dist, 'index.html'))) {
    console.error('budget: build output missing. Run npm run build first.');
    process.exit(2);
  }
  const { sizes, firstPage } = measure();
  const rows = Object.entries(sizes).sort((a, b) => b[1] - a[1]);
  for (const [file, size] of rows) console.log(`${(size / 1024).toFixed(1).padStart(8)} KB  ${chunkName(file)}`);
  const firstTotal = firstPage.reduce((s, f) => s + (sizes[f] ?? 0), 0);
  console.log(`first page: ${(firstTotal / 1024).toFixed(1)} KB gzip (${firstPage.map(chunkName).join(', ')})`);
  const problems = budgetProblems(sizes, firstPage);
  if (problems.length) {
    for (const p of problems) console.error(`budget: ${p}`);
    process.exit(1);
  }
  console.log('budget: every chunk and the first page are within budget.');
}

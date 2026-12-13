// Pure helpers for scripts/smoke.mjs, kept separate so they can be unit tested without a browser.
import { strToU8, zipSync } from 'fflate';

/** True when a request URL stays on this machine (or is an inline data, blob or about URL). */
export function isLocalUrl(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (['data:', 'blob:', 'about:'].includes(parsed.protocol)) return true;
  if (!['http:', 'https:', 'ws:', 'wss:'].includes(parsed.protocol)) return false;
  return ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname);
}

/**
 * True when a browser console message is a real problem for the smoke run:
 * any console error, plus any message about a Content Security Policy block.
 */
export function isProblemMessage(type, text) {
  if (type === 'error') return true;
  return /content security policy/i.test(text);
}

/** The environment the throwaway production server runs with. Payments and narration stay off. */
export function smokeServerEnv(base, { port, dataDir, secret }) {
  return {
    ...base,
    NODE_ENV: 'production',
    PORT: String(port),
    CLIENT_ORIGIN: `http://localhost:${port}`,
    DATABASE_URL: `${dataDir}/smoke.db`,
    JWT_SECRET: secret,
    // Empty values win over any server/.env file, so the run never reaches Stripe or OpenAI.
    STRIPE_SECRET_KEY: '',
    STRIPE_WEBHOOK_SECRET: '',
    OPENAI_API_KEY: '',
  };
}

/** A small CSV with a label, a number and a category column. */
export const SMOKE_CSV = 'city,sales,region\nMuscat,120,North\nSalalah,95,South\nSohar,80,North\nNizwa,60,Interior\nSur,45,East\n';

/** WCAG rule sets the accessibility pass checks (levels A and AA, up to 2.2). */
export const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/**
 * Turns axe-core violations into one readable line each: rule, impact, how many elements,
 * and the first element's selector.
 */
export function axeProblems(label, violations) {
  return (violations || []).map((v) => {
    const nodes = v.nodes || [];
    const first = nodes[0]?.target?.join(' ') || 'unknown element';
    return `accessibility on ${label}: ${v.id} (${v.impact || 'unknown'}) on ${nodes.length} element(s), first ${first}: ${v.help}`;
  });
}

/**
 * A minimal real Excel workbook (.xlsx) with one sheet holding the same rows as SMOKE_CSV,
 * built here so the smoke needs no binary fixture and no extra dependency.
 */
export function smokeXlsx() {
  const rows = SMOKE_CSV.trim().split('\n').map((line) => line.split(','));
  const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const col = (i) => String.fromCharCode(65 + i);
  const sheetRows = rows
    .map((cells, r) => {
      const xml = cells
        .map((v, c) => {
          const ref = `${col(c)}${r + 1}`;
          return /^-?\d+(\.\d+)?$/.test(v) ? `<c r="${ref}"><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t>${esc(v)}</t></is></c>`;
        })
        .join('');
      return `<row r="${r + 1}">${xml}</row>`;
    })
    .join('');
  const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  return zipSync({
    '[Content_Types].xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
        '</Types>',
    ),
    '_rels/.rels': strToU8(
      `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    'xl/workbook.xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="${ns}" xmlns:r="${rel}"><sheets><sheet name="Cities" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    ),
    'xl/worksheets/sheet1.xml': strToU8(`<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="${ns}"><sheetData>${sheetRows}</sheetData></worksheet>`),
  });
}

/** A CSV just over `limitBytes`, for the too large upload check. */
export function oversizedCsv(limitBytes) {
  const header = 'city,sales,region\n';
  const row = 'Muscat,120,North\n';
  return header + row.repeat(Math.ceil((limitBytes + 1024 - header.length) / row.length));
}

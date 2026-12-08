import { strFromU8, unzipSync } from 'fflate';

/**
 * Minimal reader for Excel workbooks (.xlsx, Office Open XML).
 *
 * Reads the first worksheet into header keyed string records so the shared
 * analyze() step can infer column kinds exactly as it does for CSV. Only the
 * few parts a table needs are unpacked, and every limit below is checked
 * before anything is inflated, so a small upload cannot expand into a large
 * amount of memory (zip bomb).
 */

/** Largest single part we will unpack. */
export const MAX_PART_BYTES = 50 * 1024 * 1024;
/** Largest total of all parts we will unpack. */
export const MAX_TOTAL_BYTES = 100 * 1024 * 1024;
/** Most entries we will look at in the archive directory. */
export const MAX_ENTRIES = 5000;
/** Widest sheet we will read (Excel's own limit is 16,384). */
const MAX_COLUMNS = 1000;

export class XlsxError extends Error {}

const NOT_A_WORKBOOK = 'That file is not a readable Excel workbook. Open it in Excel, save it as .xlsx and upload again, or export it as CSV.';
const PROTECTED_OR_OLD =
  'That workbook is password protected or saved in the older .xls format. Save it as an .xlsx file without a password, or export it as CSV.';
const TOO_LARGE = 'That workbook is too large to read once unpacked. Export the sheet you need as CSV and upload that.';
const NO_DATA = 'The first sheet of that workbook has no data. Move the table to the first sheet and upload again.';

/* -------------------------------- XML helpers ------------------------------- */

function decodeXml(text: string): string {
  return text
    .replace(/&(#x[0-9a-f]+|#[0-9]+|amp|lt|gt|quot|apos);/gi, (whole, ent: string) => {
      const e = ent.toLowerCase();
      if (e === 'amp') return '&';
      if (e === 'lt') return '<';
      if (e === 'gt') return '>';
      if (e === 'quot') return '"';
      if (e === 'apos') return "'";
      const code = e.startsWith('#x') ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    })
    // Excel escapes some control characters as _xHHHH_.
    .replace(/_x([0-9a-f]{4})_/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
}

function attr(tag: string, name: string): string | undefined {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*"([^"]*)"`)) ?? tag.match(new RegExp(`\\s${name}\\s*=\\s*'([^']*)'`));
  return m ? decodeXml(m[1]) : undefined;
}

/** Joins the text runs of a shared or inline string, leaving out phonetic hints. */
function richText(xml: string): string {
  const withoutPhonetic = xml.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, '');
  let out = '';
  for (const m of withoutPhonetic.matchAll(/<(?:\w+:)?t\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?t>)/g)) {
    out += decodeXml(m[1] ?? '');
  }
  return out;
}

/* ------------------------------- Workbook parts ------------------------------ */

function sharedStrings(xml: string | undefined): string[] {
  if (!xml) return [];
  const out: string[] = [];
  for (const m of xml.matchAll(/<(?:\w+:)?si\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?si>)/g)) out.push(richText(m[1] ?? ''));
  return out;
}

const BUILT_IN_DATE_FORMATS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 30, 36, 45, 46, 47, 50, 57]);

function isDateFormatCode(code: string): boolean {
  // Drop quoted literals, bracketed colors or locales, and escaped characters before looking for date tokens.
  const bare = code.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '').replace(/\\./g, '');
  return /[dmyhs]/i.test(bare) && !/^general$/i.test(bare.trim());
}

/** For each cell style index, whether it displays a date or time. */
function dateStyles(xml: string | undefined): boolean[] {
  if (!xml) return [];
  const custom = new Map<number, string>();
  for (const m of xml.matchAll(/<(?:\w+:)?numFmt\b[^>]*>/g)) {
    const id = Number(attr(m[0], 'numFmtId'));
    const code = attr(m[0], 'formatCode');
    if (Number.isFinite(id) && code !== undefined) custom.set(id, code);
  }
  const xfs = xml.match(/<(?:\w+:)?cellXfs\b[\s\S]*?<\/(?:\w+:)?cellXfs>/)?.[0] ?? '';
  const out: boolean[] = [];
  for (const m of xfs.matchAll(/<(?:\w+:)?xf\b[^>]*>/g)) {
    const id = Number(attr(m[0], 'numFmtId') ?? 0);
    const code = custom.get(id);
    out.push(code !== undefined ? isDateFormatCode(code) : BUILT_IN_DATE_FORMATS.has(id));
  }
  return out;
}

/** Turns an Excel serial day number into an ISO date, with the time when there is one. */
export function serialToIso(serial: number, date1904: boolean): string {
  // A value below one day is a time of day on its own.
  if (serial < 1) return new Date(Math.round(serial * 86_400_000)).toISOString().slice(11, 19);
  // Day 0 of the 1900 system is 1899-12-31, and Excel counts a 29 Feb 1900 that never
  // happened, so serials from 61 on are one day ahead. 1899-12-30 absorbs both.
  const epoch = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  const adjusted = !date1904 && serial < 61 ? serial + 1 : serial;
  const ms = Math.round(adjusted * 86_400_000);
  const d = new Date(epoch + ms);
  const iso = d.toISOString();
  return ms % 86_400_000 === 0 ? iso.slice(0, 10) : iso.slice(0, 19);
}

function columnIndex(ref: string | undefined, fallback: number): number {
  const letters = ref?.match(/^([A-Z]+)/i)?.[1];
  if (!letters) return fallback;
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function resolveTarget(target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const parts = ['xl'];
  for (const seg of target.split('/')) {
    if (seg === '..') parts.pop();
    else if (seg && seg !== '.') parts.push(seg);
  }
  return parts.join('/');
}

/* --------------------------------- Unpacking --------------------------------- */

function unpack(buffer: Uint8Array, wanted: (name: string) => boolean): Record<string, Uint8Array> {
  let entries = 0;
  let total = 0;
  try {
    return unzipSync(buffer, {
      filter: (file) => {
        entries += 1;
        if (entries > MAX_ENTRIES) throw new XlsxError(TOO_LARGE);
        if (!wanted(file.name)) return false;
        if (file.originalSize > MAX_PART_BYTES) throw new XlsxError(TOO_LARGE);
        total += file.originalSize;
        if (total > MAX_TOTAL_BYTES) throw new XlsxError(TOO_LARGE);
        return true;
      },
    });
  } catch (err) {
    if (err instanceof XlsxError) throw err;
    throw new XlsxError(NOT_A_WORKBOOK);
  }
}

function text(parts: Record<string, Uint8Array>, name: string): string | undefined {
  const bytes = parts[name];
  return bytes ? strFromU8(bytes) : undefined;
}

/* ---------------------------------- Reading ---------------------------------- */

export interface XlsxRead {
  records: Record<string, string>[];
  truncated: boolean;
  /** Name of the sheet that was read (the first one in the workbook). */
  sheetName: string;
  /** Sheets a person can see in Excel, including the one read. Hidden sheets are left out. */
  visibleSheetCount: number;
}

/** Reads the first worksheet. Throws XlsxError with a plain message when it cannot. */
export function readXlsx(buffer: Uint8Array, maxRows: number): XlsxRead {
  // Encrypted workbooks and old .xls files are OLE compound files, not zip archives.
  if (buffer.length >= 4 && buffer[0] === 0xd0 && buffer[1] === 0xcf && buffer[2] === 0x11 && buffer[3] === 0xe0) {
    throw new XlsxError(PROTECTED_OR_OLD);
  }
  if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) throw new XlsxError(NOT_A_WORKBOOK);

  // First pass: the small parts that say where the first sheet lives.
  const meta = unpack(buffer, (n) => n === 'xl/workbook.xml' || n === 'xl/_rels/workbook.xml.rels');
  const workbook = text(meta, 'xl/workbook.xml');
  if (!workbook) throw new XlsxError(NOT_A_WORKBOOK);
  const date1904 = /<(?:\w+:)?workbookPr\b[^>]*\sdate1904\s*=\s*"(?:1|true)"/.test(workbook);

  const sheetTags = [...workbook.matchAll(/<(?:\w+:)?sheet\b[^>]*>/g)].map((m) => m[0]);
  const firstSheet = sheetTags[0];
  const sheetName = (firstSheet && attr(firstSheet, 'name')) || 'Sheet1';
  const visibleSheetCount = Math.max(
    1,
    sheetTags.filter((tag) => !/^(hidden|veryHidden)$/.test(attr(tag, 'state') ?? '')).length,
  );
  const relId = firstSheet ? (attr(firstSheet, 'r:id') ?? attr(firstSheet, 'id')) : undefined;
  let sheetPath = 'xl/worksheets/sheet1.xml';
  const rels = text(meta, 'xl/_rels/workbook.xml.rels');
  if (relId && rels) {
    for (const m of rels.matchAll(/<(?:\w+:)?Relationship\b[^>]*>/g)) {
      if (attr(m[0], 'Id') === relId) {
        const target = attr(m[0], 'Target');
        if (target) sheetPath = resolveTarget(target);
        break;
      }
    }
  }

  // Second pass: the sheet itself plus the strings and styles it refers to.
  const parts = unpack(buffer, (n) => n === sheetPath || n === 'xl/sharedStrings.xml' || n === 'xl/styles.xml');
  const sheet = text(parts, sheetPath);
  if (!sheet) throw new XlsxError(NOT_A_WORKBOOK);
  const strings = sharedStrings(text(parts, 'xl/sharedStrings.xml'));
  const dates = dateStyles(text(parts, 'xl/styles.xml'));

  const sheetData = sheet.match(/<(?:\w+:)?sheetData\b[^>]*>([\s\S]*)<\/(?:\w+:)?sheetData>/)?.[1] ?? '';
  let header: string[] | null = null;
  const records: Record<string, string>[] = [];

  for (const rowMatch of sheetData.matchAll(/<(?:\w+:)?row\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
    const cells: string[] = [];
    let next = 0;
    for (const c of (rowMatch[1] ?? '').matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const open = ` ${c[1]}`;
      const col = columnIndex(attr(open, 'r'), next);
      next = col + 1;
      if (col >= MAX_COLUMNS) continue;
      const body = c[2] ?? '';
      const type = attr(open, 't') ?? 'n';
      const raw = body.match(/<(?:\w+:)?v\b[^>]*>([\s\S]*?)<\/(?:\w+:)?v>/)?.[1];
      let value = '';
      if (type === 'inlineStr') value = richText(body.match(/<(?:\w+:)?is\b[^>]*>([\s\S]*?)<\/(?:\w+:)?is>/)?.[1] ?? '');
      else if (raw === undefined) value = '';
      else if (type === 's') value = strings[Number(raw)] ?? '';
      else if (type === 'b') value = raw.trim() === '1' ? 'TRUE' : 'FALSE';
      else if (type === 'e') value = '';
      else if (type === 'str' || type === 'd') value = decodeXml(raw);
      else {
        const n = Number(raw);
        const style = Number(attr(open, 's') ?? 0);
        value = Number.isFinite(n) && dates[style] && n >= 0 ? serialToIso(n, date1904) : decodeXml(raw).trim();
      }
      cells[col] = value;
    }

    const filled = cells.some((v) => v !== undefined && v.trim() !== '');
    if (!filled) continue;

    if (!header) {
      const seen = new Map<string, number>();
      header = Array.from({ length: cells.length }, (_, i) => {
        const base = (cells[i] ?? '').trim() || `Column ${i + 1}`;
        const count = (seen.get(base) ?? 0) + 1;
        seen.set(base, count);
        return count === 1 ? base : `${base} ${count}`;
      });
      continue;
    }

    const record: Record<string, string> = {};
    for (let i = 0; i < header.length; i++) record[header[i]] = cells[i] ?? '';
    records.push(record);
    // One extra row tells the caller the sheet was cut at the storage cap.
    if (records.length > maxRows) break;
  }

  if (!header || records.length === 0) throw new XlsxError(NO_DATA);
  return { records: records.slice(0, maxRows), truncated: records.length > maxRows, sheetName, visibleSheetCount };
}

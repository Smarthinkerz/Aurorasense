import { parse } from 'csv-parse/sync';
import { COLUMN_NAMES_TOO_LONG, MAX_COLUMNS, MAX_NAME_OVERHEAD, TOO_MANY_COLUMNS, uniqueHeaders } from './columns.js';
import { dateReader } from './dates.js';
import { detectDelimiter, stripSepHint } from './delimiter.js';
import { isMissingMark, unitReader } from './numbers.js';

export type Row = Record<string, string | number | null>;

export interface ColumnStats {
  name: string;
  kind: 'numeric' | 'categorical' | 'datetime' | 'text';
  min?: number;
  max?: number;
  mean?: number;
  stddev?: number;
  distinct?: number;
  categories?: string[]; // top categories, capped
  nullCount: number;
}

export interface ParsedDataset {
  rows: Row[];
  columns: ColumnStats[];
  rowCount: number;
  /** True when the source had more rows than were stored. */
  truncated?: boolean;
  /** Plain text only: how many different words were kept and how many the text had. */
  words?: { kept: number; found: number };
}

const MAX_CATEGORIES = 24;
/** Most words kept from plain text, most used first. */
export const MAX_WORDS = 200;

/**
 * Decides whether a column writes decimals with a comma ("1,5" or "1.234,5"), as
 * semicolon and spreadsheet exports in many locales do. A comma followed by exactly
 * three digits is ambiguous, so the column needs at least one value with some other
 * digit count after the comma, and any dots must be thousands groups.
 */
export function usesDecimalComma(values: string[]): boolean {
  let sawDecimal = false;
  for (const v of values) {
    if (/^-?\d+,(\d{1,2}|\d{4,})$/.test(v) || /^-?\d{1,3}(\.\d{3})+,\d+$/.test(v)) sawDecimal = true;
    else if (v.includes('.') && !/^-?\d{1,3}(\.\d{3})+$/.test(v)) return false;
  }
  return sawDecimal;
}

function toNumber(v: string, decimalComma: boolean): number {
  return decimalComma ? Number(v.replace(/\./g, '').replace(',', '.')) : Number(v.replace(/,/g, ''));
}

/** A problem with the data itself. Its message is written for the person who uploaded it. */
export class ParseError extends Error {}

/**
 * Turns a csv-parse error into a sentence a customer can act on. The library's own
 * messages name internal options ("record delimiter", "trimable character").
 */
export function csvErrorMessage(err: unknown): string {
  const e = (err ?? {}) as { code?: unknown; lines?: unknown };
  const line = typeof e.lines === 'number' && e.lines > 0 ? ` on line ${e.lines}` : '';
  switch (e.code) {
    case 'CSV_QUOTE_NOT_CLOSED':
      return `A quoted value never closes${line}. Check for a missing quote mark.`;
    case 'CSV_INVALID_CLOSING_QUOTE':
    case 'CSV_INVALID_OPENING_QUOTE':
    case 'INVALID_OPENING_QUOTE':
      return `A quote mark is in an unexpected place${line}. Put quotes around the whole value or remove them.`;
    case 'CSV_MAX_RECORD_SIZE':
      return `One row is too long to read${line}.`;
    default:
      return 'That data could not be read as a table. Check that every row uses the same separator.';
  }
}

export function parseCsv(input: string, maxRows: number): ParsedDataset {
  // An Excel style `sep=;` first line names the delimiter; it is not the header.
  const { text, delimiter: hinted } = stripSepHint(input);
  let records: Record<string, string>[];
  let names: string[] = [];
  let unnamed = new Set<number>();
  try {
    records = parse(text, {
    columns: (header: string[]) => {
      if (header.length > MAX_COLUMNS) throw new ParseError(TOO_MANY_COLUMNS);
      unnamed = new Set(header.flatMap((cell, i) => (cell.trim() === '' ? [i] : [])));
      names = uniqueHeaders(header);
      return names;
    },
    // Comma, tab (pasted from a spreadsheet), semicolon or pipe.
    delimiter: hinted ?? detectDelimiter(text.slice(0, 64 * 1024)),
    skip_empty_lines: true,
    trim: true,
    relax_column_count: true,
    bom: true,
    // Stop at the storage cap instead of parsing the whole file into memory.
    // One extra record is read so callers can tell the file was truncated.
    to: maxRows + 1,
    });
  } catch (err) {
    if (err instanceof ParseError) throw err;
    throw new ParseError(csvErrorMessage(err));
  }
  const truncated = records.length > maxRows;
  const kept = records.slice(0, maxRows);
  // Lines that end in a separator make a column with no name and no values. It is not data.
  const columns = names.filter((name, i) => !unnamed.has(i) || kept.some((r) => (r[name] ?? '').trim() !== ''));
  return { ...analyze(kept, columns), truncated };
}

export function parseJson(text: string, maxRows: number): ParsedDataset {
  let value: unknown;
  try {
    value = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new ParseError('That is not valid JSON. Check for missing quotes, commas or brackets.');
  }
  let arr: unknown[];
  if (Array.isArray(value)) arr = value;
  else if (value && typeof value === 'object') {
    // Accept { data: [...] } or single object wrappers
    const firstArray = Object.values(value).find((v) => Array.isArray(v));
    arr = (firstArray as unknown[]) ?? [value];
  } else {
    throw new ParseError('That JSON has no rows. Use a list of records, one per row, such as [{"city": "Muscat", "sales": 120}].');
  }
  const records = arr
    .filter((r): r is Record<string, unknown> => !!r && typeof r === 'object' && !Array.isArray(r))
    .map((r) => {
      const flat: Record<string, string> = {};
      for (const [k, v] of Object.entries(r)) {
        flat[k] = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
      }
      return flat;
    });
  if (!records.length) throw new ParseError('No usable rows found in JSON.');
  return { ...analyze(records.slice(0, maxRows)), truncated: records.length > maxRows };
}

/** Natural-language / free text → word-frequency dataset. */
export function parseText(text: string, maxRows: number): ParsedDataset {
  const words = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2);
  const freq = new Map<string, number>();
  for (const w of words) freq.set(w, (freq.get(w) || 0) + 1);
  const records = [...freq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, Math.min(maxRows, MAX_WORDS))
    .map(([word, count]) => ({ word, count: String(count) }));
  if (!records.length) throw new ParseError('No words found in the text.');
  return { ...analyze(records), words: { kept: records.length, found: freq.size } };
}

/** Every column found in any record, in the order first seen. The first record may lack some. */
function columnNames(records: Record<string, string>[]): string[] {
  const names = new Set<string>();
  for (const record of records) {
    for (const name of Object.keys(record)) {
      names.add(name);
      if (names.size > MAX_COLUMNS) throw new ParseError(TOO_MANY_COLUMNS);
    }
  }
  return [...names];
}

/** Reads a cell. A short record must not fall through to Object.prototype ("constructor"). */
function cell(record: Record<string, string>, name: string): string {
  return Object.hasOwn(record, name) ? (record[name] ?? '').toString().trim() : '';
}

/** Pass `header` when the source declares its columns, so a declared column is kept as is. */
export function analyze(records: Record<string, string>[], header?: string[]): ParsedDataset {
  if (!records.length) throw new ParseError('The file contains no data rows.');
  const names = header ?? columnNames(records);
  if (!names.length) throw new ParseError('The file contains no data rows.');
  const nameLength = names.reduce((total, name) => total + name.length, 0);
  if (nameLength * records.length > MAX_NAME_OVERHEAD) throw new ParseError(COLUMN_NAMES_TOO_LONG);
  /** How to read a cell of each number column. */
  const readers = new Map<string, (v: string) => number>();
  const columns: ColumnStats[] = names.map((name) => {
    const raw = records.map((r) => cell(r, name));
    const nonEmpty = raw.filter((v) => v !== '');
    const nullCount = raw.length - nonEmpty.length;
    const present = nonEmpty.filter((v) => !isMissingMark(v));
    const plain = unitReader(present);
    const texts = plain ? present.map(plain) : present;
    const decimalComma = usesDecimalComma(texts);
    const nums = texts.map((v) => toNumber(v, decimalComma)).filter((n) => Number.isFinite(n));
    const numericRatio = present.length ? nums.length / present.length : 0;

    if (numericRatio > 0.85) {
      readers.set(name, (v) => (isMissingMark(v) ? NaN : toNumber(plain ? plain(v) : v, decimalComma)));
      // A loop, not Math.min(...nums): spreading a large column overflows the call stack.
      let min = Infinity;
      let max = -Infinity;
      for (const n of nums) {
        if (n < min) min = n;
        if (n > max) max = n;
      }
      const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
      const variance = nums.reduce((a, b) => a + (b - mean) ** 2, 0) / nums.length;
      return {
        name,
        kind: 'numeric',
        min,
        max,
        mean,
        stddev: Math.sqrt(variance),
        nullCount: raw.length - present.length,
      };
    }
    // "N/A" in a date column is a missing date, just as it is in a number column.
    if (dateReader(present)) {
      return { name, kind: 'datetime', nullCount: raw.length - present.length, distinct: new Set(present).size };
    }

    const distinctVals = new Set(nonEmpty);
    if (distinctVals.size <= Math.max(30, records.length * 0.5)) {
      return {
        name,
        kind: 'categorical',
        distinct: distinctVals.size,
        categories: [...distinctVals].slice(0, MAX_CATEGORIES),
        nullCount,
      };
    }
    return { name, kind: 'text', distinct: distinctVals.size, nullCount };
  });

  const rows: Row[] = records.map((r) => {
    const out: Row = {};
    for (const col of columns) {
      const v = cell(r, col.name);
      if (v === '') out[col.name] = null;
      else if (col.kind === 'numeric') {
        const n = readers.get(col.name)!(v);
        out[col.name] = Number.isFinite(n) ? n : null;
      } else if (col.kind === 'datetime' && isMissingMark(v)) out[col.name] = null;
      else out[col.name] = v;
    }
    return out;
  });

  return { rows, columns, rowCount: rows.length };
}

import { describe, expect, it } from 'vitest';
import { detectDelimiter } from '../services/delimiter.js';
import { parseCsv } from '../services/parser.js';

describe('detectDelimiter', () => {
  it('defaults to comma', () => {
    expect(detectDelimiter('')).toBe(',');
    expect(detectDelimiter('single\n1\n2')).toBe(',');
    expect(detectDelimiter('a,b\n1,2')).toBe(',');
  });

  it('detects tab, semicolon and pipe', () => {
    expect(detectDelimiter('month\trevenue\nJan\t100\nFeb\t200')).toBe('\t');
    expect(detectDelimiter('month;revenue\nJan;100\nFeb;200')).toBe(';');
    expect(detectDelimiter('month|revenue\nJan|100\nFeb|200')).toBe('|');
  });

  it('ignores delimiters inside quotes', () => {
    expect(detectDelimiter('name;note\n"Smith, J";"a, b, c"\n"Lee, K";"x"')).toBe(';');
  });

  it('prefers a delimiter with a consistent column count', () => {
    // Commas appear in the text but vary per line; tabs are steady.
    const text = 'city\tremark\nMuscat\tsunny, warm\nSalalah\tmild, green, wet';
    expect(detectDelimiter(text)).toBe('\t');
  });

  it('ignores a leading BOM and blank lines', () => {
    expect(detectDelimiter('﻿\n\na;b\n1;2\n')).toBe(';');
  });
});

describe('parseCsv with other delimiters', () => {
  it('parses tab separated data pasted from a spreadsheet', () => {
    const out = parseCsv('month\trevenue\nJan\t100\nFeb\t250\n', 100);
    expect(out.columns.map((c) => c.name)).toEqual(['month', 'revenue']);
    expect(out.rows).toEqual([
      { month: 'Jan', revenue: 100 },
      { month: 'Feb', revenue: 250 },
    ]);
  });

  it('parses semicolon separated data', () => {
    const out = parseCsv('region;units\nGCC;5\nJapan;7\n', 100);
    expect(out.rows[1]).toEqual({ region: 'Japan', units: 7 });
  });

  it('still parses comma separated data with quoted commas', () => {
    const out = parseCsv('name,score\n"Smith, J",9\n"Lee, K",8\n', 100);
    expect(out.rows[0]).toEqual({ name: 'Smith, J', score: 9 });
  });
});

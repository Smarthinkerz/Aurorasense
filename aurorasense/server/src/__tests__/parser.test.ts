import { describe, expect, it } from 'vitest';
import { analyze, parseCsv, parseJson, parseText } from '../services/parser.js';

describe('parseCsv', () => {
  it('parses headers, strips a BOM and detects column kinds', () => {
    const csv = '﻿month,revenue,region\n2026-01,100,GCC\n2026-02,200,Japan\n2026-03,300,GCC\n';
    const out = parseCsv(csv, 100);
    expect(out.rowCount).toBe(3);
    const kinds = Object.fromEntries(out.columns.map((c) => [c.name, c.kind]));
    expect(kinds).toEqual({ month: 'datetime', revenue: 'numeric', region: 'categorical' });
    const revenue = out.columns.find((c) => c.name === 'revenue')!;
    expect(revenue.min).toBe(100);
    expect(revenue.max).toBe(300);
  });

  it('tolerates ragged rows and skips empty lines', () => {
    const csv = 'a,b\n1,2\n\n3\n4,5\n';
    const out = parseCsv(csv, 100);
    expect(out.rowCount).toBe(3);
  });

  it('respects the row cap', () => {
    const lines = ['n'];
    for (let i = 0; i < 50; i++) lines.push(String(i));
    expect(parseCsv(lines.join('\n'), 10).rowCount).toBe(10);
  });

  it('reports whether rows beyond the cap were dropped', () => {
    expect(parseCsv('n\n1\n2\n3\n', 3).truncated).toBe(false);
    const capped = parseCsv('n\n1\n2\n3\n4\n', 3);
    expect(capped.truncated).toBe(true);
    expect(capped.rowCount).toBe(3);
  });

  it('stops parsing at the cap instead of reading the whole file', () => {
    // The unclosed quote far past the cap would throw if the parser kept going.
    const lines = ['n'];
    for (let i = 0; i < 20; i++) lines.push(String(i));
    lines.push('"broken');
    const parsed = parseCsv(lines.join('\n'), 5);
    expect(parsed.rowCount).toBe(5);
    expect(parsed.truncated).toBe(true);
  });

  it('does not let a __proto__ header pollute object prototypes', () => {
    const csv = '__proto__,value\npolluted,1\nstill,2\n';
    try {
      parseCsv(csv, 100);
    } catch {
      // Rejecting the header outright is also acceptable.
    }
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.prototype).not.toHaveProperty('value');
  });
});

describe('parseJson', () => {
  it('accepts an array or an object wrapping an array', () => {
    expect(parseJson('[{"x":1},{"x":2}]', 100).rowCount).toBe(2);
    expect(parseJson('{"data":[{"x":1},{"x":2},{"x":3}]}', 100).rowCount).toBe(3);
  });

  it('rejects JSON without usable rows', () => {
    expect(() => parseJson('[1,2,3]', 100)).toThrow();
    expect(() => parseJson('"text"', 100)).toThrow(
      'That JSON has no rows. Use a list of records, one per row, such as [{"city": "Muscat", "sales": 120}].',
    );
  });
});

describe('parseText', () => {
  it('builds a word frequency dataset', () => {
    const out = parseText('aurora aurora sense data data data', 100);
    expect(out.rows[0]).toMatchObject({ word: 'data' });
  });
});

describe('analyze on large columns', () => {
  it('computes min and max for a numeric column too large to spread', () => {
    const n = 300_000;
    const records = Array.from({ length: n }, (_, i) => ({ v: String(i - 1000) }));
    const { columns } = analyze(records);
    expect(columns[0].kind).toBe('numeric');
    expect(columns[0].min).toBe(-1000);
    expect(columns[0].max).toBe(n - 1001);
  });
});

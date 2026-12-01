import { describe, expect, it } from 'vitest';
import { analyze, parseCsv, usesDecimalComma } from '../services/parser.js';

describe('usesDecimalComma', () => {
  it('spots decimal commas', () => {
    expect(usesDecimalComma(['1,5', '2', '3,25'])).toBe(true);
    expect(usesDecimalComma(['1.234,5', '980,75'])).toBe(true);
    expect(usesDecimalComma(['-0,5'])).toBe(true);
  });

  it('keeps thousands separators and plain decimals as they are', () => {
    expect(usesDecimalComma(['1,234', '12,000'])).toBe(false); // three digits: thousands
    expect(usesDecimalComma(['1.5', '2.25'])).toBe(false);
    expect(usesDecimalComma(['1,234.5', '1,5'])).toBe(false); // a decimal point rules it out
    expect(usesDecimalComma(['abc', 'Smith, J'])).toBe(false);
  });
});

describe('numbers written with decimal commas', () => {
  it('reads semicolon data with decimal commas as the right values', () => {
    const out = parseCsv('city;temp\nMuscat;31,5\nOslo;-2,25\nRome;1.204,5\n', 100);
    expect(out.rows.map((r) => r.temp)).toEqual([31.5, -2.25, 1204.5]);
    const temp = out.columns.find((c) => c.name === 'temp')!;
    expect(temp.kind).toBe('numeric');
    expect(temp.min).toBe(-2.25);
    expect(temp.max).toBe(1204.5);
  });

  it('still reads comma thousands separators as before', () => {
    const out = analyze([{ v: '1,234' }, { v: '12,000' }, { v: '7' }]);
    expect(out.rows.map((r) => r.v)).toEqual([1234, 12000, 7]);
  });
});

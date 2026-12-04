import { describe, expect, it } from 'vitest';
import { columnLabel, rowLabel } from '../lib/format';

describe('rowLabel', () => {
  it('uses singular and plural wording', () => {
    expect(rowLabel(1)).toBe('1 row');
    expect(rowLabel(5)).toBe('5 rows');
    expect(rowLabel(0)).toBe('0 rows');
    expect(columnLabel(1)).toBe('1 column');
    expect(columnLabel(3)).toBe('3 columns');
  });

  it('groups thousands and guards odd input', () => {
    expect(rowLabel(12500)).toBe('12,500 rows');
    expect(rowLabel(Number.NaN)).toBe('0 rows');
    expect(rowLabel(-3)).toBe('0 rows');
  });
});

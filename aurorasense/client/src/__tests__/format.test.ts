import { describe, expect, it } from 'vitest';
import { columnLabel, describePoint, readableNumber, rowLabel } from '../lib/format';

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

describe('describePoint', () => {
  const point = { label: 'Muscat', value: 34, category: 'Coastal', note: 'C4' };

  it('names the value by its column and keeps the category and note', () => {
    expect(describePoint(point, 'temp')).toBe('Muscat, temp 34, Coastal, note C4');
  });

  it('falls back to the word value when the column is unknown', () => {
    expect(describePoint(point, null)).toBe('Muscat, value 34, Coastal, note C4');
  });

  it('leaves out a missing value or category instead of reading null', () => {
    expect(describePoint({ ...point, value: null, category: null }, 'temp')).toBe('Muscat, note C4');
  });

  it('reads long decimals and large numbers the way people say them', () => {
    expect(describePoint({ ...point, value: 1234.5678, category: null }, 'sales')).toBe('Muscat, sales 1,234.57, note C4');
    expect(readableNumber(-0.5)).toBe('-0.5');
  });
});

describe('describePoint with the label column also used for color', () => {
  it('says the name once', () => {
    expect(describePoint({ label: 'Muscat', value: 120, category: 'Muscat', note: 'A4' }, 'sales')).toBe(
      'Muscat, sales 120, note A4',
    );
  });
});

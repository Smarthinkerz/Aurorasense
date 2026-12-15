import { describe, expect, it } from 'vitest';
import { splitUnit, unitReader } from '../services/numbers.js';
import { analyze, parseCsv } from '../services/parser.js';
import { defaultTraits, generateMapping } from '../services/synesthesia.js';

const read = (...values: string[]) => {
  const d = analyze(values.map((v) => ({ v })));
  return { kind: d.columns[0].kind, nullCount: d.columns[0].nullCount, values: d.rows.map((r) => r.v) };
};

describe('numbers written with units', () => {
  it.each([
    [['$1,200', '$1,300.50', '-$40'], [1200, 1300.5, -40]],
    [['€1.234,5', '€980,75'], [1234.5, 980.75]],
    [['1.234,5 €', '980,75 €'], [1234.5, 980.75]],
    [['OMR 12.500', 'omr 3.250'], [12.5, 3.25]],
    [['120 USD', '95 USD'], [120, 95]],
    [['45%', '50.5 %', '-3%'], [45, 50.5, -3]],
    [['45,5%', '50%'], [45.5, 50]],
    [['(120)', '130', '($45)'], [-120, 130, -45]],
    [['−5', '3'], [-5, 3]],
    [['1 200,5', '12 300,25'], [1200.5, 12300.25]],
    // Accounting layouts put the sign on the first row only.
    [['$100', '200', '300'], [100, 200, 300]],
    [['1e3', '2'], [1000, 2]],
  ])('reads %j', (input, expected) => {
    expect(read(...input)).toMatchObject({ kind: 'numeric', values: expected });
  });

  it.each([
    ['mixed currencies', ['$100', '€100', '$90']],
    ['percentages next to plain numbers', ['45%', '0.45', '50%']],
    ['codes that only contain digits', ['A-100', 'B-200', 'C-300']],
    ['a currency written twice', ['$5 USD', '$6 USD']],
    ['ranges', ['10-20', '20-30', '30-40']],
  ])('leaves %s as written', (_name, input) => {
    const out = read(...input);
    expect(out.kind).not.toBe('numeric');
    expect(out.values).toEqual(input);
  });

  it('stays quick on a hostile cell', () => {
    const cell = `-${' '.repeat(100_000)}x`;
    const started = performance.now();
    expect(splitUnit(cell)).toEqual({ number: cell, unit: '' });
    expect(performance.now() - started).toBeLessThan(200);
  });

  it('has nothing to object to in an empty column', () => {
    expect(unitReader([])).not.toBeNull();
    expect(read('', '').kind).toBe('categorical');
  });
});

describe('marks for a missing number', () => {
  it('reads N/A and similar as blank inside a number column', () => {
    expect(read('1', 'N/A', '3', '-', 'null', '#N/A', '—')).toEqual({
      kind: 'numeric',
      nullCount: 5,
      values: [1, null, 3, null, null, null, null],
    });
  });

  it('keeps them as categories when the column is not numbers', () => {
    expect(read('Yes', 'None', 'N/A')).toMatchObject({ kind: 'categorical', values: ['Yes', 'None', 'N/A'] });
    expect(read('N/A', 'N/A')).toMatchObject({ kind: 'categorical', nullCount: 0, values: ['N/A', 'N/A'] });
  });
});

it('a revenue column in dollars sets height and pitch', () => {
  const d = parseCsv('month,revenue\nJan,"$1,200"\nFeb,"$1,350"\nMar,"$980"\n', 100);
  const world = generateMapping({
    environment: 'datascape',
    columns: d.columns,
    rows: d.rows,
    traits: defaultTraits(),
    datasetId: 'd',
    userId: 'u',
  });
  expect(world.dimensions).toMatchObject({ y: 'revenue', sound: 'revenue' });
  expect(world.points.map((p) => p.value)).toEqual([1200, 1350, 980]);
  expect(world.points[1].y).toBeGreaterThan(world.points[2].y);
});

import { describe, expect, it } from 'vitest';
import { defaultTraits, generateMapping, sampleEvenly } from '../services/synesthesia.js';
import { parseCsv } from '../services/parser.js';

function map(csv: string, extra: { maxPoints?: number } = {}) {
  const parsed = parseCsv(csv, 1000);
  return {
    parsed,
    mapping: generateMapping({
      environment: 'datascape',
      columns: parsed.columns,
      rows: parsed.rows,
      traits: defaultTraits(),
      datasetId: 'd1',
      userId: 'u1',
      ...extra,
    }),
  };
}

describe('generateMapping dimension rules', () => {
  it('spreads a categorical X axis by category order', () => {
    const { parsed, mapping } = map('region,sales\nNorth,10\nSouth,20\nEast,30\nNorth,40\n');
    expect(parsed.columns.find((c) => c.name === 'region')?.kind).toBe('categorical');
    const xs = mapping.points.map((p) => p.x);
    // Same category, same X; different categories, different X.
    expect(xs[0]).toBeCloseTo(xs[3]);
    expect(new Set(xs.map((x) => x.toFixed(4))).size).toBe(3);
    expect(mapping.points.map((p) => p.category)).toEqual(['North', 'South', 'East', 'North']);
  });

  it('runs datetime X from the earliest to the latest date', () => {
    const { parsed, mapping } = map('date,v\n2026-01-01,5\n2026-02-01,1\n2026-03-01,9\n');
    expect(parsed.columns.find((c) => c.name === 'date')?.kind).toBe('datetime');
    const xs = mapping.points.map((p) => p.x);
    expect(xs[0]).toBeLessThan(xs[1]);
    expect(xs[1]).toBeLessThan(xs[2]);
  });

  it('colors by the second numeric column when there is no category', () => {
    const { mapping } = map('a,b\n1,100\n2,1\n3,50\n4,2\n');
    const hues = mapping.points.map((p) => p.hue);
    // Every point gets a finite hue inside the wheel, and colors differ across values.
    for (const h of hues) {
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(360);
    }
    expect(new Set(hues.map((h) => h.toFixed(3))).size).toBeGreaterThan(1);
    expect(mapping.points.every((p) => p.category === null)).toBe(true);
  });

  it('is deterministic for the same dataset, user and environment', () => {
    const csv = 'x,y\n1,2\n3,4\n5,1\n';
    expect(map(csv).mapping.points).toEqual(map(csv).mapping.points);
  });

  it('samples down to maxPoints and gives every point a note', () => {
    const rows = Array.from({ length: 50 }, (_, i) => `${i},${i * 2}`).join('\n');
    const { mapping } = map(`a,b\n${rows}\n`, { maxPoints: 10 });
    expect(mapping.points.length).toBeLessThanOrEqual(10);
    expect(mapping.points.length).toBeGreaterThan(0);
    for (const p of mapping.points) expect(p.note).toMatch(/^[A-G]#?\d$/);
  });

  it('keeps every point finite when a column has a single repeated value', () => {
    const { mapping } = map('a,b\n7,7\n7,7\n7,7\n');
    for (const p of mapping.points) {
      for (const v of [p.x, p.y, p.z, p.size, p.hue, p.lightness]) expect(Number.isFinite(v)).toBe(true);
    }
  });
});

describe('sampleEvenly', () => {
  const rows = (n: number) => Array.from({ length: n }, (_, i) => i);

  it('keeps every row when they fit', () => {
    expect(sampleEvenly(rows(5), 10)).toEqual([0, 1, 2, 3, 4]);
    expect(sampleEvenly(rows(10), 10)).toEqual(rows(10));
  });

  it('uses the whole budget instead of a whole number stride', () => {
    // A stride of ceil(600 / 500) = 2 used to draw only 300 points.
    expect(sampleEvenly(rows(600), 500)).toHaveLength(500);
    expect(sampleEvenly(rows(501), 500)).toHaveLength(500);
  });

  it('keeps the first and last rows, in order, with no repeats', () => {
    const out = sampleEvenly(rows(1234), 500);
    expect(out[0]).toBe(0);
    expect(out[out.length - 1]).toBe(1233);
    for (let i = 1; i < out.length; i++) expect(out[i]).toBeGreaterThan(out[i - 1]);
  });

  it('spreads the picks evenly', () => {
    const out = sampleEvenly(rows(1000), 11);
    expect(out).toEqual([0, 100, 200, 300, 400, 500, 599, 699, 799, 899, 999]);
  });

  it('handles tiny limits', () => {
    expect(sampleEvenly(rows(5), 1)).toEqual([0]);
    expect(sampleEvenly(rows(5), 0)).toEqual([]);
  });
});

describe('point budget', () => {
  it('draws the full 500 points for a 600 row dataset', () => {
    const body = Array.from({ length: 600 }, (_, i) => `${i},${(i * 7) % 31}`).join('\n');
    const { mapping } = map(`a,b\n${body}\n`);
    expect(mapping.points).toHaveLength(500);
    expect(mapping.stats.rowCount).toBe(600);
  });
});

describe('columns that should not shape the world', () => {
  const lines = (n: number, row: (i: number) => string) => Array.from({ length: n }, (_, i) => row(i)).join('\n');

  it.each(['id', 'ID', 'Order ID', 'customer_id', 'userId', 'Row No.', '#', 'S/N', 'index'])(
    'ignores the record number column %j',
    (name) => {
      const { mapping } = map(`${name},region,score\n${lines(50, (i) => `${i + 1},${i % 2 ? 'N' : 'S'},${i % 5}`)}\n`);
      expect(Object.values(mapping.dimensions)).not.toContain(name);
      expect(mapping.dimensions).toMatchObject({ y: 'score', sound: 'score', color: 'region' });
      expect(mapping.narrative).toContain('"score" ranges from');
      expect(mapping.narrative).not.toContain(`"${name}"`);
      // The dataset still reports every column it has.
      expect(mapping.stats.numericColumns).toBe(2);
    },
  );

  it.each([
    ['a repeated number', 'No', (i: number) => i % 10],
    ['a measure that is not whole', 'Index', (i: number) => i + 0.5],
    ['a name that only ends in the same letters', 'paid', (i: number) => i * 100],
    ['a count', 'Units', (i: number) => i * 100],
  ])('still uses %s', (_why, name, value) => {
    const { mapping } = map(`${name},score\n${lines(50, (i) => `${value(i)},${(i % 5) / 100}`)}\n`);
    expect(mapping.dimensions.y).toBe(name);
  });

  it('uses a record number when it is the only number', () => {
    const { mapping } = map('id,city\n1,Muscat\n2,Sohar\n3,Nizwa\n');
    expect(mapping.dimensions.y).toBe('id');
  });

  it('does not give color, position or labels to a blank column', () => {
    const { mapping } = map('notes,region,score\n,North,1\n,South,2\n,North,3\n');
    expect(Object.values(mapping.dimensions)).not.toContain('notes');
    expect(mapping.dimensions).toMatchObject({ color: 'region', label: 'region' });
    expect(mapping.points.map((p) => p.category)).toEqual(['North', 'South', 'North']);
  });
});

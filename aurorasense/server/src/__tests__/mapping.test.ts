import { describe, expect, it } from 'vitest';
import { defaultTraits, generateMapping } from '../services/synesthesia.js';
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

  it('orders datetime X by row position', () => {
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

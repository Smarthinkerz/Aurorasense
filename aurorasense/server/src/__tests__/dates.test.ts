import { describe, expect, it } from 'vitest';
import { dateReader, readDate } from '../services/dates.js';
import { analyze, parseCsv } from '../services/parser.js';
import { defaultTraits, generateMapping } from '../services/synesthesia.js';

const iso = (at: number | null) => (at === null ? null : new Date(at).toISOString().slice(0, 16));
const kind = (...values: string[]) => analyze(values.map((v) => ({ v }))).columns[0].kind;
const world = (csv: string, maxPoints?: number) => {
  const d = parseCsv(csv, 2000);
  return generateMapping({
    environment: 'datascape',
    columns: d.columns,
    rows: d.rows,
    traits: defaultTraits(),
    datasetId: 'd',
    userId: 'u',
    maxPoints,
  });
};

describe('readDate', () => {
  it.each([
    ['2026-12-31', '2026-12-31T00:00'],
    ['2026/1/5', '2026-01-05T00:00'],
    ['2026-03', '2026-03-01T00:00'],
    ['2026-12-31T23:30:15.250Z', '2026-12-31T23:30'],
    ['2026-12-31 08:00 +04:00', '2026-12-31T04:00'],
    ['12/31/2026', '2026-12-31T00:00'],
    ['1/2/26 1:05 PM', '2026-01-02T13:05'],
    ['12/1/1999 12:00 am', '1999-12-01T00:00'],
    ['31 Dec 2026', '2026-12-31T00:00'],
    ['12-Mar-26', '2026-03-12T00:00'],
    ['Thursday, 31 December 2026', '2026-12-31T00:00'],
    ['Dec 31, 2026', '2026-12-31T00:00'],
    ['Sept 2026', '2026-09-01T00:00'],
  ])('reads %s', (text, expected) => {
    expect(iso(readDate(text))).toBe(expected);
  });

  it.each(['Room-1', 'A-100', 'North/1', '2026-02-30', '2026-13-01', '10-20', '4410-07', '10:30', '1/2/26 13:00 PM', '', 'May'])(
    'does not read %j as a date',
    (text) => {
      expect(readDate(text)).toBeNull();
    },
  );

  it('stays quick on a hostile cell', () => {
    const started = performance.now();
    expect(readDate(`1${' '.repeat(100_000)}x`)).toBeNull();
    expect(performance.now() - started).toBeLessThan(200);
  });
});

describe('day first or month first is settled per column', () => {
  it('a day above 12 anywhere settles every row', () => {
    const read = dateReader(['05/12/2026', '25/12/2026'])!;
    expect(iso(read('05/12/2026'))).toBe('2026-12-05T00:00');
  });
  it('is month first when nothing settles it, and day first with dots', () => {
    expect(iso(dateReader(['05/12/2026'])!('05/12/2026'))).toBe('2026-05-12T00:00');
    expect(iso(dateReader(['05.12.2026'])!('05.12.2026'))).toBe('2026-12-05T00:00');
  });
});

describe('date columns', () => {
  it('finds day first dates and leaves codes as categories', () => {
    expect(kind('25/12/2026', '26/12/2026', '01/01/2027')).toBe('datetime');
    expect(kind('Room-1', 'Room-2', 'Room-3')).toBe('categorical');
    expect(kind('North/1', 'South/2')).toBe('categorical');
  });

  it('reads N/A as a missing date', () => {
    const d = analyze([{ v: '2026-01-01' }, { v: 'N/A' }, { v: '2026-01-03' }]);
    expect(d.columns[0]).toMatchObject({ kind: 'datetime', nullCount: 1, distinct: 2 });
    expect(d.rows[1].v).toBeNull();
  });
});

describe('time order in a world', () => {
  it('runs and plays from the earliest date when the file is newest first', () => {
    const w = world('date,v\n2026-12-31,3\n2026-06-01,2\n2026-01-01,1\n');
    expect(w.points.map((p) => p.value)).toEqual([1, 2, 3]);
    expect(w.points[0].x).toBeLessThan(w.points[1].x);
    expect(w.points[1].x).toBeLessThan(w.points[2].x);
  });

  it('places points by the time between them, not by row number', () => {
    const [a, b, c] = world('date,v\n2026-01-01,1\n2026-01-02,2\n2026-01-11,3\n').points.map((p) => p.x);
    expect((b - a) / (c - a)).toBeCloseTo(0.1);
  });

  it('keeps the first and last date when a long file is sampled', () => {
    const day = (i: number) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
    const lines = Array.from({ length: 100 }, (_, i) => `${day(99 - i)},${99 - i}`);
    const values = world(`date,v\n${lines.join('\n')}\n`, 10).points.map((p) => p.value);
    expect(values[0]).toBe(0);
    expect(values[9]).toBe(99);
  });

  it('puts rows with no date last and keeps every position finite', () => {
    const w = world('date,v\n,9\n2026-01-02,2\n2026-01-01,1\n');
    expect(w.points.map((p) => p.value)).toEqual([1, 2, 9]);
    expect(w.points.every((p) => Number.isFinite(p.x))).toBe(true);
  });

  it('still draws a dataset stored earlier whose "date" column holds codes', () => {
    const w = generateMapping({
      environment: 'datascape',
      columns: [
        { name: 'room', kind: 'datetime', nullCount: 0 },
        { name: 'v', kind: 'numeric', min: 1, max: 2, mean: 1.5, stddev: 0.5, nullCount: 0 },
      ],
      rows: [
        { room: 'Room-1', v: 2 },
        { room: 'Room-2', v: 1 },
      ],
      traits: defaultTraits(),
      datasetId: 'd',
      userId: 'u',
    });
    expect(w.points.map((p) => p.value)).toEqual([2, 1]);
    expect(w.points[0].x).toBeLessThan(w.points[1].x);
  });
});

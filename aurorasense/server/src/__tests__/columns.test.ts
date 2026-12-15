import { strToU8, zipSync } from 'fflate';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { COLUMN_NAMES_TOO_LONG, MAX_COLUMNS, TOO_MANY_COLUMNS, uniqueHeaders } from '../services/columns.js';
import { analyze, parseCsv, parseJson } from '../services/parser.js';
import { readXlsx } from '../services/xlsx.js';

// No outbound requests: the app runs in process against an in memory SQLite database.
const names = (d: { columns: { name: string }[] }) => d.columns.map((c) => c.name);

describe('no column is lost while reading data', () => {
  it('keeps a JSON field that first appears in a later record', () => {
    const d = parseJson('[{"a":1},{"a":2,"b":3},{"b":5,"c":"x"}]', 2000);
    expect(names(d)).toEqual(['a', 'b', 'c']);
    expect(d.rows).toEqual([
      { a: 1, b: null, c: null },
      { a: 2, b: 3, c: null },
      { a: null, b: 5, c: 'x' },
    ]);
    expect(d.columns[1]).toMatchObject({ kind: 'numeric', min: 3, max: 5, nullCount: 1 });
  });

  it('keeps every CSV column when the first data line is short', () => {
    const d = parseCsv('a,b,c\n1,2\n3,4,5\n6,7,8\n', 2000);
    expect(names(d)).toEqual(['a', 'b', 'c']);
    expect(d.rows[0]).toEqual({ a: 1, b: 2, c: null });
    expect(d.rows[1].c).toBe(5);
  });

  it('keeps both columns when a CSV header repeats a name', () => {
    const d = parseCsv('city,sales,sales\nMuscat,1,9\nSohar,2,8\n', 2000);
    expect(names(d)).toEqual(['city', 'sales', 'sales 2']);
    expect(d.rows[0]).toEqual({ city: 'Muscat', sales: 1, 'sales 2': 9 });
  });

  it('names blank CSV headers that hold data and drops the empty one a trailing comma makes', () => {
    expect(names(parseCsv(',sales\nMuscat,1\nSohar,2\n', 2000))).toEqual(['Column 1', 'sales']);
    expect(names(parseCsv('city,sales,\nMuscat,1,\nSohar,2,\n', 2000))).toEqual(['city', 'sales']);
    // A named column stays even when it is blank.
    expect(names(parseCsv('city,sales,notes\nMuscat,1,\n', 2000))).toEqual(['city', 'sales', 'notes']);
  });

  it('never invents a name the header already uses', () => {
    expect(uniqueHeaders(['x', 'x', 'x 2', 'x'])).toEqual(['x', 'x 3', 'x 2', 'x 4']);
    expect(uniqueHeaders(['', 'Column 1', undefined])).toEqual(['Column 1', 'Column 1 2', 'Column 3']);
    const wide = uniqueHeaders(Array.from({ length: 500 }, (_, i) => (i % 2 ? 'x' : '')));
    expect(new Set(wide).size).toBe(500);
  });

  it('reads a missing "constructor" field as blank, not as code', () => {
    const d = parseJson('[{"a":1},{"a":2,"constructor":"Ferrari"}]', 2000);
    expect(d.rows).toEqual([{ a: 1, constructor: null }, { a: 2, constructor: 'Ferrari' }]);
  });

  it('says so when a header has no names and there are no values', () => {
    expect(() => parseCsv(',\n,\n', 2000)).toThrow('The file contains no data rows.');
  });
});

describe('very wide data is refused instead of exhausting the server', () => {
  const wideRecord = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`k${i}`, '1']));

  it('accepts the limit and refuses one more, in every format', () => {
    const header = (n: number) => Array.from({ length: n }, (_, i) => `k${i}`).join(',');
    const line = (n: number) => Array(n).fill('1').join(',');
    expect(parseCsv(`${header(MAX_COLUMNS)}\n${line(MAX_COLUMNS)}\n`, 10).columns).toHaveLength(MAX_COLUMNS);
    expect(() => parseCsv(`${header(MAX_COLUMNS + 1)}\n${line(MAX_COLUMNS + 1)}\n`, 10)).toThrow(TOO_MANY_COLUMNS);
    expect(parseJson(JSON.stringify([wideRecord(MAX_COLUMNS)]), 10).columns).toHaveLength(MAX_COLUMNS);
    expect(() => parseJson(JSON.stringify([wideRecord(MAX_COLUMNS + 1)]), 10)).toThrow(TOO_MANY_COLUMNS);
  });

  it('counts columns spread across records, not only those in the first one', () => {
    const spread = Array.from({ length: MAX_COLUMNS + 1 }, (_, i) => ({ [`k${i}`]: '1' }));
    expect(() => analyze(spread)).toThrow(TOO_MANY_COLUMNS);
  });

  it('refuses names so long that repeating them in every row would fill memory', () => {
    const long = 'n'.repeat(200_000);
    expect(() => analyze(Array.from({ length: 2000 }, () => ({ [long]: '1' })))).toThrow(COLUMN_NAMES_TOO_LONG);
  });

  it('refuses a workbook with values past the limit but ignores blank formatted cells there', () => {
    // Column ALM is number 1,001.
    const book = (far: string) =>
      Buffer.from(
        zipSync({
          'xl/workbook.xml': strToU8('<workbook><sheets><sheet name="Data" sheetId="1"/></sheets></workbook>'),
          'xl/worksheets/sheet1.xml': strToU8(
            `<worksheet><sheetData><row r="1"><c r="A1" t="str"><v>x</v></c></row><row r="2"><c r="A2"><v>5</v></c>${far}</row></sheetData></worksheet>`,
          ),
        }),
      );
    expect(readXlsx(book('<c r="ALM2" s="1"/>'), 10).records).toEqual([{ x: '5' }]);
    expect(() => readXlsx(book('<c r="ALM2"><v>7</v></c>'), 10)).toThrow(TOO_MANY_COLUMNS);
  });

  it('answers a hostile upload with a plain 422 and keeps serving', async () => {
    const app = createApp();
    const reg = await request(app)
      .post('/api/auth/register')
      .send({ email: 'wide@test.io', password: 'password123' });
    const auth = `Bearer ${reg.body.token}`;
    // Under 1 MB, yet 60,000 columns by 2,000 rows used to run the process out of memory.
    const content = JSON.stringify([wideRecord(60_000), ...Array.from({ length: 1999 }, () => ({ k0: '1' }))]);
    expect(content.length).toBeLessThan(1024 * 1024);
    const res = await request(app)
      .post('/api/datasets')
      .set('Authorization', auth)
      .send({ name: 'Wide', sourceType: 'json', content });
    expect(res.status).toBe(422);
    expect(res.body.error).toBe(`Couldn't read that data: ${TOO_MANY_COLUMNS}`);
    expect(TOO_MANY_COLUMNS).not.toMatch(/[‒–—―-]/);
    const list = await request(app).get('/api/datasets').set('Authorization', auth);
    expect(list.status).toBe(200);
    expect(list.body.datasets).toEqual([]);
  });
});

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { strToU8, zipSync } from 'fflate';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { users } from '../db.js';
import { MAX_PART_BYTES, readXlsx, serialToIso, XlsxError } from '../services/xlsx.js';

// Workbooks are built in memory or read from a local fixture; no network.
const app = createApp();
const here = path.dirname(fileURLToPath(import.meta.url));

const WORKBOOK = `<?xml version="1.0" encoding="UTF-8"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="Data" sheetId="1" r:id="rId7"/><sheet name="Other" sheetId="2" r:id="rId8"/></sheets></workbook>`;
const RELS = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId8" Type="worksheet" Target="worksheets/sheet2.xml"/>
<Relationship Id="rId7" Type="worksheet" Target="worksheets/data.xml"/>
</Relationships>`;
const STYLES = `<styleSheet><numFmts count="1"><numFmt numFmtId="164" formatCode="d\\-mmm\\-yy"/></numFmts>
<cellXfs count="3"><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="4"/></cellXfs></styleSheet>`;
const STRINGS = `<sst><si><t>Name</t></si><si><t>Score</t></si><si><r><t>Ada </t></r><r><rPr><b/></rPr><t>L&amp;ovelace</t></r></si><si><t>Day</t></si><si><t>Grace</t><rPh><t>gureisu</t></rPh></si></sst>`;

function sheet(rows: string): string {
  return `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`;
}

function build(sheetXml: string, extra: Record<string, Uint8Array> = {}): Buffer {
  return Buffer.from(
    zipSync({
      'xl/workbook.xml': strToU8(WORKBOOK),
      'xl/_rels/workbook.xml.rels': strToU8(RELS),
      'xl/styles.xml': strToU8(STYLES),
      'xl/sharedStrings.xml': strToU8(STRINGS),
      'xl/worksheets/data.xml': strToU8(sheetXml),
      'xl/worksheets/sheet2.xml': strToU8(sheet('<row r="1"><c r="A1" t="inlineStr"><is><t>wrong sheet</t></is></c></row>')),
      ...extra,
    }),
  );
}

const BASIC = sheet(`
<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>3</v></c><c r="D1" t="inlineStr"><is><t>Passed</t></is></c></row>
<row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>91.5</v></c><c r="C2" s="1"><v>46023</v></c><c r="D2" t="b"><v>1</v></c></row>
<row r="3"/>
<row r="4"><c r="A4" t="s"><v>4</v></c><c r="C4" s="1"><v>46054.5</v></c><c r="D4" t="b"><v>0</v></c></row>
<row r="5"><c r="A5" t="str"><v>Linus</v></c><c r="B5" s="2"><v>77</v></c><c r="C5" t="e"><v>#N/A</v></c></row>`);

describe('readXlsx', () => {
  it('reads the first sheet named in the workbook, with strings, numbers, dates and booleans', () => {
    const { records, truncated } = readXlsx(build(BASIC), 100);
    expect(truncated).toBe(false);
    expect(records).toEqual([
      { Name: 'Ada L&ovelace', Score: '91.5', Day: '2026-01-01', Passed: 'TRUE' },
      { Name: 'Grace', Score: '', Day: '2026-02-01T12:00:00', Passed: 'FALSE' },
      { Name: 'Linus', Score: '77', Day: '', Passed: '' },
    ]);
  });

  it('reports the sheet it read and how many sheets a person can see', () => {
    const read = readXlsx(build(BASIC), 100);
    expect(read).toMatchObject({ sheetName: 'Data', visibleSheetCount: 2 });

    const hiddenOther = WORKBOOK.replace('<sheet name="Other" sheetId="2" r:id="rId8"/>', '<sheet name="Other" sheetId="2" state="hidden" r:id="rId8"/>');
    const oneVisible = readXlsx(build(BASIC, { 'xl/workbook.xml': strToU8(hiddenOther) }), 100);
    expect(oneVisible).toMatchObject({ sheetName: 'Data', visibleSheetCount: 1 });

    const escapedName = WORKBOOK.replace('name="Data"', 'name="Q1 &amp; Q2"');
    expect(readXlsx(build(BASIC, { 'xl/workbook.xml': strToU8(escapedName) }), 100).sheetName).toBe('Q1 & Q2');
  });

  it('names blank and repeated headers and keeps columns in place across gaps', () => {
    const xml = sheet(`
<row r="1"><c r="A1" t="inlineStr"><is><t>x</t></is></c><c r="C1" t="inlineStr"><is><t>x</t></is></c></row>
<row r="2"><c r="A2"><v>1</v></c><c r="B2"><v>2</v></c><c r="C2"><v>3</v></c></row>`);
    expect(readXlsx(build(xml), 10).records).toEqual([{ x: '1', 'Column 2': '2', 'x 2': '3' }]);
  });

  it('stops at the row cap and reports truncation', () => {
    const rows = ['<row r="1"><c r="A1" t="inlineStr"><is><t>n</t></is></c></row>'];
    for (let i = 2; i <= 30; i++) rows.push(`<row r="${i}"><c r="A${i}"><v>${i}</v></c></row>`);
    const { records, truncated } = readXlsx(build(sheet(rows.join(''))), 5);
    expect(records).toHaveLength(5);
    expect(truncated).toBe(true);
  });

  it('converts serial dates in both date systems', () => {
    expect(serialToIso(1, false)).toBe('1900-01-01');
    expect(serialToIso(61, false)).toBe('1900-03-01');
    expect(serialToIso(46023, false)).toBe('2026-01-01');
    expect(serialToIso(0, true)).toBe('00:00:00');
    expect(serialToIso(1, true)).toBe('1904-01-02');
    expect(serialToIso(0.75, false)).toBe('18:00:00');
  });

  it('refuses files that are not workbooks, are encrypted, or have no data', () => {
    const cases: [Buffer, RegExp][] = [
      [Buffer.from('a,b\n1,2'), /not a readable Excel workbook/],
      [Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), /password protected or saved in the older .xls format/],
      [Buffer.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]), /not a readable Excel workbook/],
      [build(sheet('')), /first sheet of that workbook has no data/],
      [build(sheet('<row r="1"><c r="A1" t="inlineStr"><is><t>only a header</t></is></c></row>')), /has no data/],
      [Buffer.from(zipSync({ 'hello.txt': strToU8('hi') })), /not a readable Excel workbook/],
    ];
    for (const [buf, message] of cases) {
      expect(() => readXlsx(buf, 10)).toThrow(XlsxError);
      expect(() => readXlsx(buf, 10)).toThrow(message);
    }
  });

  it('refuses a sheet that would unpack beyond the size limit before inflating it', () => {
    // Highly compressible: a few kilobytes on disk, over the limit once unpacked.
    const huge = new Uint8Array(MAX_PART_BYTES + 1).fill(0x20);
    const buf = build(sheet(''), { 'xl/worksheets/data.xml': huge });
    expect(buf.length).toBeLessThan(1024 * 1024);
    expect(() => readXlsx(buf, 10)).toThrow(/too large to read once unpacked/);
    // Compressing the large fixture is slow on shared CI runners with coverage on (it took just
    // over 5 seconds once), so this test gets more time than the default.
  }, 30_000);

  it('reads a workbook saved by a real spreadsheet library', () => {
    const buf = fs.readFileSync(path.join(here, 'fixtures/sales-openpyxl.xlsx'));
    const { records } = readXlsx(buf, 100);
    expect(records).toEqual([
      { Month: '2026-01-01', Region: 'North', Revenue: '1200.5', Active: 'TRUE' },
      { Month: '2026-02-01', Region: 'South', Revenue: '980', Active: 'FALSE' },
      { Month: '2026-03-01', Region: 'North & East', Revenue: '1430.25', Active: 'TRUE' },
    ]);
  });
});

describe('POST /api/datasets with an .xlsx file', () => {
  async function token() {
    const email = `xlsx-${Math.random().toString(36).slice(2)}@test.io`;
    const res = await request(app).post('/api/auth/register').send({ email, password: 'password123' });
    users.setSubscription(res.body.user.id, { tier: 'pro' });
    return res.body.token as string;
  }

  it('creates a dataset with inferred column kinds', async () => {
    const t = await token();
    const buf = fs.readFileSync(path.join(here, 'fixtures/sales-openpyxl.xlsx'));
    const res = await request(app).post('/api/datasets').set('Authorization', `Bearer ${t}`).attach('file', buf, 'Q1 sales.XLSX');
    expect(res.status).toBe(201);
    expect(res.body.dataset).toMatchObject({ name: 'Q1 sales', sourceType: 'xlsx', rowCount: 3 });
    const kinds = Object.fromEntries((res.body.dataset.columns as { name: string; kind: string }[]).map((c) => [c.name, c.kind]));
    expect(kinds).toEqual({ Month: 'datetime', Region: 'categorical', Revenue: 'numeric', Active: 'categorical' });
  });

  it('tells the app which sheet was read when a workbook has several', async () => {
    const t = await token();
    const res = await request(app).post('/api/datasets').set('Authorization', `Bearer ${t}`).attach('file', build(BASIC), 'two sheets.xlsx');
    expect(res.status).toBe(201);
    expect(res.body.sheets).toEqual({ read: 'Data', count: 2 });

    const csv = await request(app)
      .post('/api/datasets')
      .set('Authorization', `Bearer ${t}`)
      .send({ name: 'Plain', sourceType: 'csv', content: 'a,b\n1,2\n' });
    expect(csv.status).toBe(201);
    expect(csv.body.sheets).toBeUndefined();
  });

  it('answers an unreadable workbook with a plain 422 and does not use an upload', async () => {
    const t = await token();
    const res = await request(app)
      .post('/api/datasets')
      .set('Authorization', `Bearer ${t}`)
      .attach('file', Buffer.from('not really a workbook'), 'broken.xlsx');
    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({ code: 'WORKBOOK' });
    expect(res.body.error).toMatch(/not a readable Excel workbook/);
    const list = await request(app).get('/api/datasets').set('Authorization', `Bearer ${t}`);
    expect(list.body.datasets).toHaveLength(0);
  });
});

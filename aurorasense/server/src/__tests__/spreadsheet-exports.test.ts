import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { users } from '../db.js';
import { stripSepHint } from '../services/delimiter.js';
import { parseCsv } from '../services/parser.js';

describe('stripSepHint', () => {
  it('reads and removes an Excel style sep= line', () => {
    expect(stripSepHint('sep=;\r\na;b\r\n1;2')).toEqual({ text: 'a;b\r\n1;2', delimiter: ';' });
    expect(stripSepHint('\uFEFF"sep=|"\na|b')).toEqual({ text: 'a|b', delimiter: '|' });
    expect(stripSepHint('SEP=\t\na\tb')).toEqual({ text: 'a\tb', delimiter: '\t' });
  });

  it('drops a hint naming an unsupported delimiter but leaves detection to the caller', () => {
    expect(stripSepHint('sep=#\na,b\n1,2')).toEqual({ text: 'a,b\n1,2', delimiter: undefined });
  });

  it('leaves ordinary data alone', () => {
    expect(stripSepHint('a,b\n1,2')).toEqual({ text: 'a,b\n1,2' });
    expect(stripSepHint('separator,value\n1,2')).toEqual({ text: 'separator,value\n1,2' });
    expect(stripSepHint('name\nsep=;')).toEqual({ text: 'name\nsep=;' });
  });
});

describe('parseCsv with a sep= hint', () => {
  it('uses the named delimiter and keeps the real header', () => {
    const out = parseCsv('sep=;\r\ncity;temp\r\nMuscat;31,5\r\nOslo;-2,25\r\n', 100);
    expect(out.columns.map((c) => c.name)).toEqual(['city', 'temp']);
    expect(out.rows.map((r) => r.temp)).toEqual([31.5, -2.25]);
  });

  it('trusts the hint over detection', () => {
    // Detection alone would pick the comma, which appears once on every line.
    const out = parseCsv('sep=;\nlabel;value\nA, B;1\nC, D;2\n', 100);
    expect(out.rows.map((r) => r.label)).toEqual(['A, B', 'C, D']);
  });
});

const app = createApp();
let counter = 0;
async function proUser() {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ email: `export-${++counter}@test.io`, password: 'password123' });
  expect(res.status).toBe(201);
  users.setSubscription(res.body.user.id, { tier: 'pro' });
  return res.body.token as string;
}

async function uploadAndRead(token: string, content: string, filename: string) {
  const created = await request(app)
    .post('/api/datasets')
    .set('Authorization', `Bearer ${token}`)
    .attach('file', Buffer.from(content, 'utf-8'), filename);
  expect(created.status, filename).toBe(201);
  const read = await request(app)
    .get(`/api/datasets/${created.body.dataset.id}`)
    .set('Authorization', `Bearer ${token}`);
  expect(read.status).toBe(200);
  return read.body.dataset as { columns: { name: string; kind: string }[]; rows: Record<string, unknown>[] };
}

describe('spreadsheet exports uploaded as files', () => {
  it('reads a semicolon CSV with a byte order mark, CRLF and decimal commas', async () => {
    const token = await proUser();
    const ds = await uploadAndRead(
      token,
      '\uFEFFcity;temp\r\nMuscat;31,5\r\nOslo;-2,25\r\nRome;18,75\r\n',
      'europe-export.csv',
    );
    expect(ds.columns.map((c) => c.name)).toEqual(['city', 'temp']);
    expect(ds.columns.find((c) => c.name === 'temp')!.kind).toBe('numeric');
    expect(ds.rows.map((r) => r.temp)).toEqual([31.5, -2.25, 18.75]);
    expect(ds.rows.map((r) => r.city)).toEqual(['Muscat', 'Oslo', 'Rome']);
  });

  it('reads a file that starts with a sep= line', async () => {
    const token = await proUser();
    const ds = await uploadAndRead(token, 'sep=;\r\ncity;temp\r\nMuscat;31,5\r\nOslo;-2,25\r\n', 'hinted.csv');
    expect(ds.columns.map((c) => c.name)).toEqual(['city', 'temp']);
    expect(ds.rows.map((r) => r.temp)).toEqual([31.5, -2.25]);
  });

  it('reads a tab separated file saved with a .txt name when CSV is chosen', async () => {
    const token = await proUser();
    const created = await request(app)
      .post('/api/datasets')
      .set('Authorization', `Bearer ${token}`)
      .field('sourceType', 'csv')
      .attach('file', Buffer.from('city\ttemp\nMuscat\t31.5\nOslo\t-2.25\n'), 'copied.txt');
    expect(created.status).toBe(201);
    expect(created.body.dataset.columns.map((c: { name: string }) => c.name)).toEqual(['city', 'temp']);
  });
});

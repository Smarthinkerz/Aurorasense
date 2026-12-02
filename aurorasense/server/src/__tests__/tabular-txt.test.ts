import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { looksTabSeparated } from '../services/delimiter.js';

describe('looksTabSeparated', () => {
  it('accepts a header and rows with the same number of tabs', () => {
    expect(looksTabSeparated('city\ttemp\nOslo\t4\nRome\t18\n')).toBe(true);
    expect(looksTabSeparated('\uFEFFa\tb\tc\r\n1\t2\t3\r\n')).toBe(true);
    // Empty trailing cells still keep their tabs.
    expect(looksTabSeparated('a\tb\tc\n1\t\t\n')).toBe(true);
  });

  it('rejects prose, a single line and ragged tabs', () => {
    expect(looksTabSeparated('The quick brown fox.\nJumps over the lazy dog.')).toBe(false);
    expect(looksTabSeparated('a\tb\tc')).toBe(false);
    expect(looksTabSeparated('a\tb\nsome prose here\nmore\tprose\tand\ttabs')).toBe(false);
    expect(looksTabSeparated('')).toBe(false);
  });

  it('ignores tabs inside quoted cells', () => {
    expect(looksTabSeparated('a\tb\n"x\ty"\t2\n')).toBe(true);
  });
});

const app = createApp();
let counter = 0;
async function token() {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ email: `tabular-txt-${++counter}@test.io`, password: 'password123' });
  expect(res.status).toBe(201);
  return res.body.token as string;
}

function utf16le(text: string): Buffer {
  return Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]);
}

describe('POST /api/datasets with a .txt file', () => {
  it('loads a tab delimited .txt export as a table', async () => {
    const res = await request(app)
      .post('/api/datasets')
      .set('Authorization', `Bearer ${await token()}`)
      .attach('file', Buffer.from('city\ttemp\r\nOslo\t4\r\nRome\t18\r\n'), 'weather.txt');
    expect(res.status).toBe(201);
    expect(res.body.dataset.sourceType).toBe('csv');
    expect(res.body.dataset.rowCount).toBe(2);
    expect(res.body.dataset.columns.map((c: { name: string }) => c.name)).toEqual(['city', 'temp']);
  });

  it('loads an Excel "Unicode Text" (UTF-16) .txt export as a table', async () => {
    const res = await request(app)
      .post('/api/datasets')
      .set('Authorization', `Bearer ${await token()}`)
      .attach('file', utf16le('city\ttemp\r\nZürich\t8.5\r\nMálaga\t19\r\n'), 'weather.txt');
    expect(res.status).toBe(201);
    expect(res.body.dataset.sourceType).toBe('csv');
    const temp = res.body.dataset.columns.find((c: { name: string }) => c.name === 'temp');
    expect(temp.kind).toBe('numeric');
    expect(temp.max).toBe(19);
  });

  it('still treats prose .txt files as text', async () => {
    const res = await request(app)
      .post('/api/datasets')
      .set('Authorization', `Bearer ${await token()}`)
      .attach('file', Buffer.from('Aurora borealis lights dance.\nAurora australis too.\n'), 'notes.txt');
    expect(res.status).toBe(201);
    expect(res.body.dataset.sourceType).toBe('text');
  });

  it('respects an explicit text sourceType and leaves .md files as text', async () => {
    const t = await token();
    const explicit = await request(app)
      .post('/api/datasets')
      .set('Authorization', `Bearer ${t}`)
      .field('sourceType', 'text')
      .attach('file', Buffer.from('word\tcount\naurora\t2\n'), 'table.txt');
    expect(explicit.status).toBe(201);
    expect(explicit.body.dataset.sourceType).toBe('text');

    const md = await request(app)
      .post('/api/datasets')
      .set('Authorization', `Bearer ${t}`)
      .attach('file', Buffer.from('word\tcount\naurora\t2\n'), 'notes.md');
    expect(md.status).toBe(201);
    expect(md.body.dataset.sourceType).toBe('text');
  });
});

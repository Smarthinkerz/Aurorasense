import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { users } from '../db.js';
import { datasetNameFromFile } from '../routes/datasets.js';

const app = createApp();

let counter = 0;
async function proUser() {
  const email = `upload-${++counter}@test.io`;
  const res = await request(app).post('/api/auth/register').send({ email, password: 'password123' });
  expect(res.status).toBe(201);
  // Pro removes the monthly quota so each case can upload freely.
  users.setSubscription(res.body.user.id, { tier: 'pro' });
  return res.body.token as string;
}

function sendFile(token: string, content: string | Buffer, filename: string) {
  return request(app)
    .post('/api/datasets')
    .set('Authorization', `Bearer ${token}`)
    .attach('file', Buffer.isBuffer(content) ? content : Buffer.from(content), filename);
}

describe('file uploads by type', () => {
  it('accepts .csv, .json, .txt and .md and picks the parser from the extension', async () => {
    const token = await proUser();
    const cases: [string, string, string][] = [
      ['a,b\n1,2\n3,4', 'numbers.csv', 'csv'],
      ['[{"a":1},{"a":2}]', 'items.JSON', 'json'],
      ['first line\nsecond line', 'notes.txt', 'text'],
      ['# Title\n\nSome words here', 'readme.md', 'text'],
    ];
    for (const [content, filename, sourceType] of cases) {
      const res = await sendFile(token, content, filename);
      expect(res.status, filename).toBe(201);
      expect(res.body.dataset.sourceType).toBe(sourceType);
    }
  });

  it('rejects unsupported extensions with 415 and does not use an upload', async () => {
    const token = await proUser();
    for (const filename of ['sheet.xlsx', 'photo.png', 'script.exe', 'noextension']) {
      const res = await sendFile(token, 'a,b\n1,2', filename);
      expect(res.status, filename).toBe(415);
      expect(res.body.code).toBe('FILE_TYPE');
    }
    const list = await request(app).get('/api/datasets').set('Authorization', `Bearer ${token}`);
    expect(list.body.datasets).toHaveLength(0);
  });

  it('rejects binary content even with an accepted extension', async () => {
    const token = await proUser();
    const binary = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00, 0x08, 0x00]);
    const res = await sendFile(token, binary, 'renamed.csv');
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('BINARY');
  });

  it('stores a clean name built from the file name', async () => {
    const token = await proUser();
    const res = await sendFile(token, 'a,b\n1,2', 'Q1   sales\treport.csv');
    expect(res.status).toBe(201);
    expect(res.body.dataset.name).toBe('Q1 sales report');
  });

  it('caps very long file names at 120 characters', async () => {
    const token = await proUser();
    const res = await sendFile(token, 'a,b\n1,2', `${'x'.repeat(300)}.csv`);
    expect(res.status).toBe(201);
    expect(res.body.dataset.name).toHaveLength(120);
  });

  it('returns 413 with a clear message when the file is over the limit', async () => {
    const token = await proUser();
    const big = Buffer.alloc(10 * 1024 * 1024 + 1, 'a');
    const res = await sendFile(token, big, 'huge.csv');
    expect(res.status).toBe(413);
    expect(res.body.error).toMatch(/10 MB/);
  });

  it('rejects a blank pasted name', async () => {
    const token = await proUser();
    const res = await request(app)
      .post('/api/datasets')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: '   ', sourceType: 'csv', content: 'a,b\n1,2' });
    expect(res.status).toBe(400);
  });
});

describe('datasetNameFromFile', () => {
  it('drops directories, the extension and control characters', () => {
    expect(datasetNameFromFile('C:\\Users\\me\\data.csv')).toBe('data');
    expect(datasetNameFromFile('../../etc/passwd.txt')).toBe('passwd');
    expect(datasetNameFromFile('bad\u0000name\u0007.csv')).toBe('bad name');
  });

  it('falls back to a readable default when nothing is left', () => {
    expect(datasetNameFromFile('.csv')).toBe('Untitled dataset');
    expect(datasetNameFromFile('   .json')).toBe('Untitled dataset');
    expect(datasetNameFromFile('')).toBe('Untitled dataset');
  });
});

describe('pasted content', () => {
  it('rejects pasted content that contains NUL bytes, like file uploads do', async () => {
    const token = await proUser();
    const res = await request(app)
      .post('/api/datasets')
      .set('Authorization', `Bearer ${token}`)
      .send({ content: 'a,b\n1,\u00002', sourceType: 'csv' });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('BINARY');
    const list = await request(app).get('/api/datasets').set('Authorization', `Bearer ${token}`);
    expect(list.body.datasets).toHaveLength(0);
  });

  it('still accepts ordinary pasted CSV', async () => {
    const token = await proUser();
    const res = await request(app)
      .post('/api/datasets')
      .set('Authorization', `Bearer ${token}`)
      .send({ content: 'a,b\n1,2', sourceType: 'csv' });
    expect(res.status).toBe(201);
    expect(res.body.dataset.name).toBe('Pasted data');
  });
});

describe('empty uploads and invalid JSON', () => {
  it('rejects empty and whitespace only files with a plain message and no upload used', async () => {
    const token = await proUser();
    for (const [content, filename] of [
      ['', 'blank.csv'],
      ['', 'blank.json'],
      ['', 'blank.txt'],
      [' \n\n\t ', 'spaces.csv'],
      ['﻿', 'bom-only.csv'],
    ]) {
      const res = await sendFile(token, content, filename);
      expect(res.status, filename).toBe(422);
      expect(res.body.code, filename).toBe('EMPTY');
      expect(res.body.error).toBe('That file is empty. Choose a file that has data in it.');
    }
    const list = await request(app).get('/api/datasets').set('Authorization', `Bearer ${token}`);
    expect(list.body.datasets).toHaveLength(0);
  });

  it('asks for data when pasted content is blank', async () => {
    const token = await proUser();
    for (const content of ['', '   \n ']) {
      const res = await request(app)
        .post('/api/datasets')
        .set('Authorization', `Bearer ${token}`)
        .send({ content });
      expect(res.status).toBe(422);
      expect(res.body).toEqual({ error: 'Paste some data first.', code: 'EMPTY' });
    }
  });

  it('explains invalid JSON instead of showing the parser error', async () => {
    const token = await proUser();
    const res = await sendFile(token, '{name: "Muscat"}', 'cities.json');
    expect(res.status).toBe(422);
    expect(res.body.error).toBe(
      "Couldn't read that data: That is not valid JSON. Check for missing quotes, commas or brackets.",
    );
    expect(res.body.error).not.toMatch(/position|Unexpected/);
  });

  it('accepts JSON that starts with a byte order mark', async () => {
    const token = await proUser();
    const res = await sendFile(token, '﻿[{"city":"Muscat","temp":31}]', 'bom.json');
    expect(res.status).toBe(201);
    expect(res.body.dataset.rowCount).toBe(1);
  });
});

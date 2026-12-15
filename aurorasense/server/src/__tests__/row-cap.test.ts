import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { config } from '../config.js';
import { users } from '../db.js';
import { MAX_WORDS } from '../services/parser.js';
import { MAX_POINTS } from '../services/synesthesia.js';

// No outbound requests: the app runs in process against an in memory SQLite database.
const app = createApp();

let counter = 0;
async function proUser() {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ email: `rowcap-${++counter}@test.io`, password: 'password123' });
  expect(res.status).toBe(201);
  // Pro removes the monthly quota so each case can upload freely.
  users.setSubscription(res.body.user.id, { tier: 'pro' });
  return res.body.token as string;
}

const csv = (rows: number) => ['n,v', ...Array.from({ length: rows }, (_, i) => `${i + 1},${(i * 7) % 13}`)].join('\n');

describe('stored row cap through the upload API', () => {
  it('keeps 2,000 rows by default, which is more than one world draws', () => {
    expect(config.maxStoredRows).toBe(2000);
    expect(config.maxStoredRows).toBeGreaterThanOrEqual(MAX_POINTS);
  });

  it('stores a CSV at the cap in full and does not flag it as trimmed', async () => {
    const token = await proUser();
    const res = await request(app)
      .post('/api/datasets')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'At cap', sourceType: 'csv', content: csv(config.maxStoredRows) });
    expect(res.status).toBe(201);
    expect(res.body.dataset.rowCount).toBe(config.maxStoredRows);
    expect(res.body.truncated).toBe(false);
  });

  it('trims a pasted CSV one row over the cap, keeps the first rows and says so', async () => {
    const token = await proUser();
    const res = await request(app)
      .post('/api/datasets')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Over cap', sourceType: 'csv', content: csv(config.maxStoredRows + 1) });
    expect(res.status).toBe(201);
    expect(res.body.dataset.rowCount).toBe(config.maxStoredRows);
    expect(res.body.truncated).toBe(true);

    const stored = await request(app)
      .get(`/api/datasets/${res.body.dataset.id}`)
      .set('Authorization', `Bearer ${token}`);
    const rows = stored.body.dataset.rows as { n: number }[];
    expect(rows).toHaveLength(config.maxStoredRows);
    expect(rows[0].n).toBe(1);
    expect(rows[rows.length - 1].n).toBe(config.maxStoredRows);
  });

  it('trims an uploaded CSV file the same way', async () => {
    const token = await proUser();
    const res = await request(app)
      .post('/api/datasets')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', Buffer.from(csv(config.maxStoredRows + 50)), 'big.csv');
    expect(res.status).toBe(201);
    expect(res.body.dataset.rowCount).toBe(config.maxStoredRows);
    expect(res.body.truncated).toBe(true);
  });

  it('trims pasted JSON the same way', async () => {
    const token = await proUser();
    const items = Array.from({ length: config.maxStoredRows + 1 }, (_, i) => ({ n: i + 1 }));
    const res = await request(app)
      .post('/api/datasets')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Big JSON', sourceType: 'json', content: JSON.stringify(items) });
    expect(res.status).toBe(201);
    expect(res.body.dataset.rowCount).toBe(config.maxStoredRows);
    expect(res.body.truncated).toBe(true);
  });

  it('reports how many different words a text had when only the most used are kept', async () => {
    const token = await proUser();
    const word = (i: number) => `word${String(i).padStart(4, '0')}`;
    const send = (count: number, name: string) =>
      request(app)
        .post('/api/datasets')
        .set('Authorization', `Bearer ${token}`)
        // The last word is used twice, so it must survive the cut.
        .attach('file', Buffer.from([...Array.from({ length: count }, (_, i) => word(i)), word(count - 1)].join(' ')), name);

    const over = await send(MAX_WORDS + 50, 'long.txt');
    expect(over.status).toBe(201);
    expect(over.body.words).toEqual({ kept: MAX_WORDS, found: MAX_WORDS + 50 });
    expect(over.body.dataset.rowCount).toBe(MAX_WORDS);
    const stored = await request(app)
      .get(`/api/datasets/${over.body.dataset.id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(stored.body.dataset.rows[0]).toEqual({ word: word(MAX_WORDS + 49), count: 2 });

    const at = await send(MAX_WORDS, 'short.txt');
    expect(at.body.words).toEqual({ kept: MAX_WORDS, found: MAX_WORDS });

    const table = await request(app)
      .post('/api/datasets')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Table', sourceType: 'csv', content: csv(3) });
    expect(table.body).not.toHaveProperty('words');
  });
});

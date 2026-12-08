import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { REQUEST_TOO_LARGE_MESSAGE, createApp } from '../app.js';
import { users } from '../db.js';

const app = createApp();

/** A JSON body just over the 100 KB cap for routes other than dataset uploads. */
const oversized = 'x'.repeat(110 * 1024);

describe('JSON body size limits', () => {
  it('refuses an oversized sign in body before reading it, with a plain message', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'big@test.io', password: oversized });
    expect(res.status).toBe(413);
    expect(res.body).toEqual({ error: REQUEST_TOO_LARGE_MESSAGE });
  });

  it('refuses an oversized register body', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'big-reg@test.io', password: 'password123', name: oversized });
    expect(res.status).toBe(413);
    expect(res.body.error).toBe(REQUEST_TOO_LARGE_MESSAGE);
  });

  it('refuses an oversized form encoded body too', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .type('form')
      .send(`email=big@test.io&password=${oversized}`);
    expect(res.status).toBe(413);
  });

  it('still accepts pasted data well over 100 KB on the datasets route', async () => {
    const reg = await request(app).post('/api/auth/register').send({ email: 'paste-big@test.io', password: 'password123' });
    expect(reg.status).toBe(201);
    users.setSubscription(reg.body.user.id, { tier: 'pro' });
    const rows = Array.from({ length: 20_000 }, (_, i) => `${i},${i * 2},region${i % 7}`).join('\n');
    const content = `id,value,region\n${rows}\n`;
    expect(content.length).toBeGreaterThan(300 * 1024);
    const res = await request(app)
      .post('/api/datasets')
      .set({ Authorization: `Bearer ${reg.body.token}` })
      .send({ name: 'Big paste', sourceType: 'csv', content });
    expect(res.status).toBe(201);
    expect(res.body.dataset.columns.map((c: { name: string }) => c.name)).toEqual(['id', 'value', 'region']);
  });

  it('keeps the upload wording for pasted data over the dataset body cap', async () => {
    const reg = await request(app).post('/api/auth/register').send({ email: 'paste-huge@test.io', password: 'password123' });
    const res = await request(app)
      .post('/api/datasets')
      .set({ Authorization: `Bearer ${reg.body.token}` })
      .send({ content: 'y'.repeat(13 * 1024 * 1024) });
    expect(res.status).toBe(413);
    expect(res.body.error).toMatch(/upload limit/);
  });
});

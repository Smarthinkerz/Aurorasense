import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { LOGIN_FAILURES_PER_EMAIL, RATE_LIMIT_MESSAGES, createApp } from '../app.js';
import { MAPPINGS_PER_MINUTE, MAPPING_RATE_MESSAGE } from '../routes/rest.js';

// No test here may reach a real service (narration would call OpenAI if a key were set).
beforeAll(() => {
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('network disabled in tests'))));
});
afterAll(() => {
  vi.unstubAllGlobals();
});

const CSV = `month,revenue,region
2026-01,12000,GCC
2026-02,15500,GCC
2026-03,9800,Japan`;

async function register(app: ReturnType<typeof createApp>, email: string) {
  const res = await request(app).post('/api/auth/register').send({ email, password: 'password123', name: 'Test' });
  expect(res.status).toBe(201);
  return res.body.token as string;
}

// Each sign in runs bcrypt, which is slow under coverage instrumentation.
describe('sign in limit per email', { timeout: 30_000 }, () => {
  it('blocks an email after repeated failures, even with the right password, but not other emails', async () => {
    const app = createApp();
    await register(app, 'guess@test.io');
    await register(app, 'other@test.io');

    for (let i = 0; i < LOGIN_FAILURES_PER_EMAIL; i++) {
      const bad = await request(app).post('/api/auth/login').send({ email: 'guess@test.io', password: `wrongpass-${i}` });
      expect(bad.status).toBe(401);
    }

    // Same account in different letter case still counts as the same account.
    const blocked = await request(app).post('/api/auth/login').send({ email: ' GUESS@test.io ', password: 'password123' });
    expect(blocked.status).toBe(429);
    expect(blocked.headers['content-type']).toMatch(/application\/json/);
    expect(blocked.body).toEqual({ error: RATE_LIMIT_MESSAGES.login, code: 'RATE_LIMIT' });

    const other = await request(app).post('/api/auth/login').send({ email: 'other@test.io', password: 'password123' });
    expect(other.status).toBe(200);
  });

  it('does not count successful sign ins', async () => {
    const app = createApp();
    await register(app, 'regular@test.io');
    for (let i = 0; i < LOGIN_FAILURES_PER_EMAIL + 2; i++) {
      const ok = await request(app).post('/api/auth/login').send({ email: 'regular@test.io', password: 'password123' });
      expect(ok.status).toBe(200);
    }
  });
});

describe('rate limit responses', () => {
  it('answers the address limit on auth routes with a plain JSON message', async () => {
    const app = createApp();
    let last: request.Response | undefined;
    for (let i = 0; i < 31; i++) {
      last = await request(app).post('/api/auth/register').send({});
    }
    expect(last!.status).toBe(429);
    expect(last!.headers['content-type']).toMatch(/application\/json/);
    expect(last!.body).toEqual({ error: RATE_LIMIT_MESSAGES.auth, code: 'RATE_LIMIT' });
  });

  it('keeps customer facing limit messages plain', () => {
    const all = [...Object.values(RATE_LIMIT_MESSAGES), MAPPING_RATE_MESSAGE];
    for (const message of all) {
      expect(message).not.toMatch(/[–—-]/);
      expect(message.endsWith('.')).toBe(true);
    }
  });
});

describe('scene generation limit per account', { timeout: 30_000 }, () => {
  it('limits one account without affecting another', async () => {
    const app = createApp();
    const tokenA = await register(app, 'scenes-a@test.io');
    const tokenB = await register(app, 'scenes-b@test.io');

    async function upload(token: string) {
      const res = await request(app)
        .post('/api/datasets')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Revenue', sourceType: 'csv', content: CSV });
      expect(res.status).toBe(201);
      return res.body.dataset.id as string;
    }
    const datasetA = await upload(tokenA);
    const datasetB = await upload(tokenB);

    const generate = (token: string, datasetId: string) =>
      request(app)
        .post('/api/mappings/generate')
        .set('Authorization', `Bearer ${token}`)
        .send({ datasetId, environment: 'datascape' });

    for (let i = 0; i < MAPPINGS_PER_MINUTE; i++) {
      expect((await generate(tokenA, datasetA)).status).toBe(200);
    }
    const limited = await generate(tokenA, datasetA);
    expect(limited.status).toBe(429);
    expect(limited.body).toEqual({ error: MAPPING_RATE_MESSAGE, code: 'RATE_LIMIT' });

    expect((await generate(tokenB, datasetB)).status).toBe(200);
  });

  it('still asks for a sign in before counting', async () => {
    const app = createApp();
    const res = await request(app).post('/api/mappings/generate').send({ datasetId: 'x', environment: 'datascape' });
    expect(res.status).toBe(401);
  });
});

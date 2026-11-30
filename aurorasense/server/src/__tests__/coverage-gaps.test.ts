import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { config } from '../config.js';
import { narrate, type SynestheticMapping } from '../services/synesthesia.js';

const app = createApp();

async function makeUser(email: string) {
  const res = await request(app).post('/api/auth/register').send({ email, password: 'password123', name: 'Test' });
  expect(res.status).toBe(201);
  return res.body.token as string;
}

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

/* ------------------------------ narrate ------------------------------- */

describe('narrate (OpenAI is always mocked here)', () => {
  const mapping = { narrative: 'Built in narrative.', environment: 'ocean' } as SynestheticMapping;
  const fetchMock = vi.fn();
  const originalKey = config.openaiApiKey;

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    config.openaiApiKey = originalKey;
    vi.unstubAllGlobals();
  });

  it('makes no request without a key', async () => {
    config.openaiApiKey = '';
    expect(await narrate(mapping, 'sales')).toBe('Built in narrative.');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('uses the model text when the call succeeds', async () => {
    config.openaiApiKey = 'test-key-not-real';
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ choices: [{ message: { content: '  Waves rise with revenue.  ' } }] }), { status: 200 }),
    );
    expect(await narrate(mapping, 'sales')).toBe('Waves rise with revenue.');
    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers.Authorization).toBe('Bearer test-key-not-real');
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('falls back on an upstream error', async () => {
    config.openaiApiKey = 'test-key-not-real';
    fetchMock.mockResolvedValue(new Response('nope', { status: 500 }));
    expect(await narrate(mapping, 'sales')).toBe('Built in narrative.');
  });

  it('gives up after the timeout instead of hanging scene generation', async () => {
    config.openaiApiKey = 'test-key-not-real';
    // Never answers; only the abort signal can end it.
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(init.signal?.reason))),
    );
    const started = Date.now();
    expect(await narrate(mapping, 'sales', { timeoutMs: 50 })).toBe('Built in narrative.');
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

/* ------------------------------ profile ------------------------------- */

describe('profile route', () => {
  it('returns null before the quiz and the saved answers after', async () => {
    const token = await makeUser('gap-profile@test.io');
    const before = await request(app).get('/api/profile').set(auth(token));
    expect(before.status).toBe(200);
    expect(before.body.profile).toBeNull();

    const answers = Array(15).fill(2);
    expect((await request(app).put('/api/profile').set(auth(token)).send({ answers })).status).toBe(200);
    const after = await request(app).get('/api/profile').set(auth(token));
    expect(after.body.profile.answers).toEqual(answers);
    expect(typeof after.body.profile.learningStyle).toBe('string');
  });

  it('requires sign in', async () => {
    expect((await request(app).get('/api/profile')).status).toBe(401);
    expect((await request(app).put('/api/profile').send({ answers: [1] })).status).toBe(401);
  });
});

/* ----------------------------- analytics ------------------------------ */

describe('analytics routes', () => {
  it('rejects oversized payloads', async () => {
    const token = await makeUser('gap-analytics-big@test.io');
    const res = await request(app)
      .post('/api/analytics/events')
      .set(auth(token))
      .send({ type: 'export_png', payload: { blob: 'x'.repeat(5000) } });
    expect(res.status).toBe(413);
  });

  it('summarizes only the signed in user', async () => {
    const a = await makeUser('gap-analytics-a@test.io');
    const b = await makeUser('gap-analytics-b@test.io');
    await request(app).post('/api/analytics/events').set(auth(a)).send({ type: 'export_png' });
    await request(app).post('/api/analytics/events').set(auth(a)).send({ type: 'export_png' });
    const sumB = await request(app).get('/api/analytics/summary').set(auth(b));
    expect(sumB.status).toBe(200);
    expect(JSON.stringify(sumB.body.events)).not.toContain('export_png');
    expect(sumB.body.datasets).toBe(0);
  });

  it('requires sign in', async () => {
    expect((await request(app).post('/api/analytics/events').send({ type: 'x' })).status).toBe(401);
    expect((await request(app).get('/api/analytics/summary')).status).toBe(401);
  });
});

/* ------------------------------ mappings ------------------------------ */

describe('mapping generation', () => {
  it("cannot generate from another user's dataset", async () => {
    const owner = await makeUser('gap-map-owner@test.io');
    const other = await makeUser('gap-map-other@test.io');
    const up = await request(app)
      .post('/api/datasets')
      .set(auth(owner))
      .attach('file', Buffer.from('a,b\n1,2\n3,4\n'), 'small.csv');
    expect(up.status).toBe(201);
    const res = await request(app)
      .post('/api/mappings/generate')
      .set(auth(other))
      .send({ datasetId: up.body.dataset.id, environment: 'datascape' });
    expect(res.status).toBe(404);
  });
});

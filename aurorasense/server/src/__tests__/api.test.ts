import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { users } from '../db.js';

const app = createApp();

const CSV = `month,revenue,region,orders
2026-01,12000,GCC,140
2026-02,15500,GCC,171
2026-03,9800,Japan,102
2026-04,20100,Japan,240
2026-05,17600,GCC,199`;

async function makeUser(email: string) {
  const res = await request(app).post('/api/auth/register').send({ email, password: 'password123', name: 'Test' });
  expect(res.status).toBe(201);
  return res.body.token as string;
}

describe('health', () => {
  it('responds ok', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });
});

describe('auth', () => {
  it('registers, rejects duplicates, logs in, returns profile', async () => {
    const token = await makeUser('auth@test.io');
    const dup = await request(app).post('/api/auth/register').send({ email: 'auth@test.io', password: 'password123' });
    expect(dup.status).toBe(409);

    const bad = await request(app).post('/api/auth/login').send({ email: 'auth@test.io', password: 'wrongpass1' });
    expect(bad.status).toBe(401);

    const login = await request(app).post('/api/auth/login').send({ email: 'auth@test.io', password: 'password123' });
    expect(login.status).toBe(200);
    expect(login.body.hasProfile).toBe(false);

    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe('auth@test.io');
    expect(me.body.user.tier).toBe('free');
  });

  it('rejects unauthenticated access', async () => {
    const res = await request(app).get('/api/datasets');
    expect(res.status).toBe(401);
  });
});

describe('datasets + parsing', () => {
  it('uploads CSV content, detects column kinds, retrieves rows', async () => {
    const token = await makeUser('data@test.io');
    const up = await request(app)
      .post('/api/datasets')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Revenue', sourceType: 'csv', content: CSV });
    expect(up.status).toBe(201);
    const cols = up.body.dataset.columns as { name: string; kind: string }[];
    expect(cols.find((c) => c.name === 'revenue')?.kind).toBe('numeric');
    expect(cols.find((c) => c.name === 'region')?.kind).toBe('categorical');
    expect(up.body.dataset.rowCount).toBe(5);

    const get = await request(app)
      .get(`/api/datasets/${up.body.dataset.id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(get.status).toBe(200);
    expect(get.body.dataset.rows[0].revenue).toBe(12000);
  });

  it('uploads JSON and rejects garbage', async () => {
    const token = await makeUser('json@test.io');
    const up = await request(app)
      .post('/api/datasets')
      .set('Authorization', `Bearer ${token}`)
      .send({ sourceType: 'json', content: JSON.stringify([{ a: 1, b: 'x' }, { a: 2, b: 'y' }]) });
    expect(up.status).toBe(201);
    expect(up.body.dataset.rowCount).toBe(2);

    const bad = await request(app)
      .post('/api/datasets')
      .set('Authorization', `Bearer ${token}`)
      .send({ sourceType: 'json', content: '{{{not json' });
    expect(bad.status).toBe(422);
  });

  it('blocks cross-user access (IDOR)', async () => {
    const tokenA = await makeUser('owner@test.io');
    const tokenB = await makeUser('intruder@test.io');
    const up = await request(app)
      .post('/api/datasets')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ sourceType: 'csv', content: CSV });
    const id = up.body.dataset.id;

    const read = await request(app).get(`/api/datasets/${id}`).set('Authorization', `Bearer ${tokenB}`);
    expect(read.status).toBe(404);
    const del = await request(app).delete(`/api/datasets/${id}`).set('Authorization', `Bearer ${tokenB}`);
    expect(del.status).toBe(404);
  });

  it('enforces the free-tier 3 uploads/month limit', async () => {
    const token = await makeUser('limit@test.io');
    for (let i = 0; i < 3; i++) {
      const r = await request(app)
        .post('/api/datasets')
        .set('Authorization', `Bearer ${token}`)
        .send({ sourceType: 'csv', content: CSV, name: `ds${i}` });
      expect(r.status).toBe(201);
    }
    const fourth = await request(app)
      .post('/api/datasets')
      .set('Authorization', `Bearer ${token}`)
      .send({ sourceType: 'csv', content: CSV });
    expect(fourth.status).toBe(402);
    expect(fourth.body.code).toBe('UPLOAD_LIMIT');
  });
});

describe('cognitive profile + synesthetic mapping', () => {
  it('saves quiz answers, computes traits, generates a personalized mapping', async () => {
    const token = await makeUser('map@test.io');
    const quiz = await request(app)
      .put('/api/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ answers: [3, 0, 1, 3, 0, 1, 3, 0, 1, 3, 0, 1, 0, 2, 2] });
    expect(quiz.status).toBe(200);
    expect(quiz.body.profile.learningStyle).toBe('visual');

    const login = await request(app).post('/api/auth/login').send({ email: 'map@test.io', password: 'password123' });
    expect(login.body.hasProfile).toBe(true);

    const up = await request(app)
      .post('/api/datasets')
      .set('Authorization', `Bearer ${token}`)
      .send({ sourceType: 'csv', content: CSV });
    const id = up.body.dataset.id;

    const gen = await request(app)
      .post('/api/mappings/generate')
      .set('Authorization', `Bearer ${token}`)
      .send({ datasetId: id, environment: 'datascape' });
    expect(gen.status).toBe(200);
    const m = gen.body.mapping;
    expect(m.points.length).toBe(5);
    expect(m.dimensions.y).toBe('revenue');
    expect(m.points[0].note).toMatch(/^[A-G]#?\d$/);
    expect(m.points.every((p: { hue: number }) => p.hue >= 0 && p.hue < 360)).toBe(true);

    // Determinism: same dataset+user+environment → same seed and geometry
    const gen2 = await request(app)
      .post('/api/mappings/generate')
      .set('Authorization', `Bearer ${token}`)
      .send({ datasetId: id, environment: 'datascape' });
    expect(gen2.body.mapping.seed).toBe(m.seed);
    expect(gen2.body.mapping.points[0].x).toBe(m.points[0].x);
  });

  it('gates premium environments on the free tier', async () => {
    const token = await makeUser('gate@test.io');
    const up = await request(app)
      .post('/api/datasets')
      .set('Authorization', `Bearer ${token}`)
      .send({ sourceType: 'csv', content: CSV });
    const res = await request(app)
      .post('/api/mappings/generate')
      .set('Authorization', `Bearer ${token}`)
      .send({ datasetId: up.body.dataset.id, environment: 'cosmic' });
    expect(res.status).toBe(402);
    expect(res.body.code).toBe('TIER');
  });

  it('allows premium environments after upgrade', async () => {
    const token = await makeUser('pro@test.io');
    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    users.setSubscription(me.body.user.id, { tier: 'pro' });
    // re-login to refresh tier claim
    const login = await request(app).post('/api/auth/login').send({ email: 'pro@test.io', password: 'password123' });
    const proToken = login.body.token;

    const up = await request(app)
      .post('/api/datasets')
      .set('Authorization', `Bearer ${proToken}`)
      .send({ sourceType: 'csv', content: CSV });
    const res = await request(app)
      .post('/api/mappings/generate')
      .set('Authorization', `Bearer ${proToken}`)
      .send({ datasetId: up.body.dataset.id, environment: 'cosmic' });
    expect(res.status).toBe(200);
    expect(res.body.mapping.environment).toBe('cosmic');
  });
});

describe('billing + analytics', () => {
  it('lists tiers and reports payments disabled without Stripe keys', async () => {
    const res = await request(app).get('/api/billing/tiers');
    expect(res.status).toBe(200);
    expect(res.body.tiers.length).toBe(3);
    expect(res.body.paymentsEnabled).toBe(false);

    const token = await makeUser('bill@test.io');
    const checkout = await request(app)
      .post('/api/billing/checkout')
      .set('Authorization', `Bearer ${token}`)
      .send({ tier: 'pro' });
    expect(checkout.status).toBe(503);
    expect(checkout.body.code).toBe('PAYMENTS_DISABLED');
  });

  it('records analytics events and summarizes them', async () => {
    const token = await makeUser('analytics@test.io');
    await request(app)
      .post('/api/analytics/events')
      .set('Authorization', `Bearer ${token}`)
      .send({ type: 'scene_view', payload: { environment: 'datascape' } });
    const sum = await request(app).get('/api/analytics/summary').set('Authorization', `Bearer ${token}`);
    expect(sum.status).toBe(200);
    expect(sum.body.events[0]).toEqual({ type: 'scene_view', count: 1 });
  });
});

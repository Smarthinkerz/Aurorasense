import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { users } from '../db.js';
import { parseCsv } from '../services/parser.js';
import { defaultTraits, generateMapping } from '../services/synesthesia.js';

const app = createApp();
let counter = 0;
async function userWithTier(tier: 'free' | 'pro' | 'enterprise') {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ email: `env-${++counter}@test.io`, password: 'password123' });
  expect(res.status).toBe(201);
  if (tier !== 'free') users.setSubscription(res.body.user.id, { tier });
  return res.body.token as string;
}

async function environments(token: string) {
  const res = await request(app).get('/api/mappings/environments').set('Authorization', `Bearer ${token}`);
  expect(res.status).toBe(200);
  return res.body.environments as { id: string; available: boolean }[];
}

describe('GET /api/mappings/environments', () => {
  it('requires sign in', async () => {
    const res = await request(app).get('/api/mappings/environments');
    expect(res.status).toBe(401);
  });

  it('marks only the free environments available on the free plan', async () => {
    const list = await environments(await userWithTier('free'));
    expect(list.map((e) => e.id).sort()).toEqual(['cosmic', 'datascape', 'geometric', 'neuralweb', 'ocean']);
    expect(list.filter((e) => e.available).map((e) => e.id).sort()).toEqual(['datascape', 'geometric']);
  });

  it('marks every environment available on Pro and Enterprise', async () => {
    for (const tier of ['pro', 'enterprise'] as const) {
      const list = await environments(await userWithTier(tier));
      expect(list.every((e) => e.available), tier).toBe(true);
    }
  });
});

describe('column kinds', () => {
  it('classifies a column of mostly unique strings as text, not categorical', () => {
    const lines = ['comment,score'];
    for (let i = 0; i < 40; i++) lines.push(`note number ${i},${i}`);
    const parsed = parseCsv(lines.join('\n'), 1000);
    const comment = parsed.columns.find((c) => c.name === 'comment')!;
    expect(comment.kind).toBe('text');
    expect(comment.distinct).toBe(40);
    expect(comment).not.toHaveProperty('categories');
  });
});

describe('categorical X beyond the stored category list', () => {
  it('still places every point inside the scene and repeats the same layout', () => {
    // 28 distinct labels: categorical (30 or fewer) but only the first 24 are kept as categories.
    const lines = ['label,value'];
    for (let i = 0; i < 28; i++) lines.push(`L${i},${i * 3}`);
    const parsed = parseCsv(lines.join('\n'), 1000);
    const label = parsed.columns.find((c) => c.name === 'label')!;
    expect(label.kind).toBe('categorical');
    expect(label.categories).toHaveLength(24);

    const build = () =>
      generateMapping({
        environment: 'datascape',
        columns: parsed.columns,
        rows: parsed.rows,
        traits: defaultTraits(),
        datasetId: 'd-cat',
        userId: 'u-cat',
      });
    const first = build();
    const second = build();
    expect(first.dimensions.x).toBe('label');
    expect(first.points).toHaveLength(28);
    for (const p of first.points) {
      expect(Number.isFinite(p.x)).toBe(true);
      expect(Number.isFinite(p.y)).toBe(true);
    }
    expect(second.points.map((p) => p.x)).toEqual(first.points.map((p) => p.x));
  });
});

describe('missing numeric cells', () => {
  it('falls back to row order for X and to height for color when a cell is empty', () => {
    const parsed = parseCsv('a,b\n1,10\n,20\n3,30\n4,40\n', 1000);
    const mapping = generateMapping({
      environment: 'datascape',
      columns: parsed.columns,
      rows: parsed.rows,
      traits: defaultTraits(),
      datasetId: 'd-gap',
      userId: 'u-gap',
    });
    expect(mapping.dimensions.x).toBe('a');
    expect(mapping.dimensions.color).toBe('a');
    expect(mapping.points).toHaveLength(4);
    for (const p of mapping.points) {
      expect(Number.isFinite(p.x)).toBe(true);
      expect(p.hue).toBeGreaterThanOrEqual(0);
      expect(p.hue).toBeLessThan(360);
    }
  });
});

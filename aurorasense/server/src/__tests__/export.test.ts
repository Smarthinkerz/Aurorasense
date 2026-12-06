import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { db, events, users } from '../db.js';

// No outbound requests: the app runs in process against an in memory SQLite database.
const app = createApp();

async function register(email: string) {
  const res = await request(app).post('/api/auth/register').send({ email, password: 'password123', name: 'Export Tester' });
  expect(res.status).toBe(201);
  return { token: res.body.token as string, id: res.body.user.id as string };
}

describe('GET /api/auth/export', () => {
  it('requires a signed in user', async () => {
    const res = await request(app).get('/api/auth/export');
    expect(res.status).toBe(401);
  });

  it('returns an empty but complete export for a new account', async () => {
    const { token, id } = await register('export-new@test.io');
    const res = await request(app).get('/api/auth/export').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toMatch(/^attachment; filename="aurorasense-export-\d{4}-\d{2}-\d{2}\.json"$/);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.format).toBe('aurorasense-export');
    expect(res.body.version).toBe(1);
    expect(res.body.account).toMatchObject({
      id,
      email: 'export-new@test.io',
      name: 'Export Tester',
      tier: 'free',
      hasPaidSubscription: false,
    });
    expect(res.body.cognitiveProfile).toBeNull();
    expect(res.body.datasets).toEqual([]);
    expect(Array.isArray(res.body.events)).toBe(true);
  });

  it('includes datasets with rows and mappings, the profile and events', async () => {
    const { token, id } = await register('export-full@test.io');
    const auth = { Authorization: `Bearer ${token}` };

    const upload = await request(app)
      .post('/api/datasets')
      .set(auth)
      .attach('file', Buffer.from('city,temp\nMuscat,31\nSalalah,26\n'), 'weather.csv');
    expect(upload.status).toBe(201);
    const datasetId = upload.body.dataset.id as string;
    db.prepare(
      "INSERT INTO mappings (id, datasetId, environment, config) VALUES ('m-exp', ?, 'galaxy', '{\"x\":\"temp\"}')",
    ).run(datasetId);
    db.prepare(
      "INSERT INTO cognitive_profiles (id, userId, learningStyle, answers, traits) VALUES ('p-exp', ?, 'visual', '[1,2]', '{\"visual\":0.8}')",
    ).run(id);
    events.create({ userId: id, type: 'view', payload: '{"page":"studio"}' });

    const res = await request(app).get('/api/auth/export').set(auth);
    expect(res.status).toBe(200);

    expect(res.body.cognitiveProfile).toMatchObject({ learningStyle: 'visual', answers: [1, 2], traits: { visual: 0.8 } });
    expect(res.body.datasets).toHaveLength(1);
    const [ds] = res.body.datasets;
    expect(ds).toMatchObject({ id: datasetId, name: 'weather', rowCount: 2, live: false });
    expect(ds.columns.map((c: { name: string }) => c.name)).toEqual(['city', 'temp']);
    expect(ds.rows).toHaveLength(2);
    expect(ds.rows[0].city).toBe('Muscat');
    expect(ds.mappings).toEqual([
      expect.objectContaining({ id: 'm-exp', environment: 'galaxy', config: { x: 'temp' } }),
    ]);
    expect(res.body.events).toContainEqual(expect.objectContaining({ type: 'view', payload: { page: 'studio' } }));
  });

  it('never includes the password hash or payment identifiers', async () => {
    const { token, id } = await register('export-paid@test.io');
    users.setSubscription(id, { tier: 'pro', stripeCustomerId: 'cus_secret_export', stripeSubId: 'sub_secret_export' });
    const res = await request(app).get('/api/auth/export').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.account.tier).toBe('pro');
    expect(res.body.account.hasPaidSubscription).toBe(true);
    const text = JSON.stringify(res.body);
    expect(text).not.toContain('passwordHash');
    expect(text).not.toContain(users.findById(id)!.passwordHash);
    expect(text).not.toContain('cus_secret_export');
    expect(text).not.toContain('sub_secret_export');
  });

  it('only exports the signed in account', async () => {
    const a = await register('export-a@test.io');
    const b = await register('export-b@test.io');
    await request(app)
      .post('/api/datasets')
      .set('Authorization', `Bearer ${a.token}`)
      .attach('file', Buffer.from('x,y\n1,2\n'), 'private.csv');
    const res = await request(app).get('/api/auth/export').set('Authorization', `Bearer ${b.token}`);
    expect(res.status).toBe(200);
    expect(res.body.account.id).toBe(b.id);
    expect(res.body.datasets).toEqual([]);
    expect(JSON.stringify(res.body)).not.toContain('private');
  });

  it('refuses a token whose account no longer exists', async () => {
    const { token, id } = await register('export-gone@test.io');
    // Remove the row directly so the token is still well formed.
    db.prepare('DELETE FROM users WHERE id = ?').run(id);
    const res = await request(app).get('/api/auth/export').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401);
  });
});

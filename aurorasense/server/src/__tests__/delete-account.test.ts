import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { db, events, users } from '../db.js';

// No outbound requests: the app runs in process against an in memory SQLite database.
const app = createApp();

async function register(email: string) {
  const res = await request(app).post('/api/auth/register').send({ email, password: 'password123' });
  expect(res.status).toBe(201);
  return { token: res.body.token as string, id: res.body.user.id as string };
}

const count = (table: string, column: string, value: string) =>
  (db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${column} = ?`).get(value) as { n: number }).n;

describe('DELETE /api/auth/account', () => {
  it('requires a signed in user', async () => {
    const res = await request(app).delete('/api/auth/account').send({ password: 'password123' });
    expect(res.status).toBe(401);
  });

  it('asks for the password', async () => {
    const { token } = await register('del-nopw@test.io');
    const res = await request(app).delete('/api/auth/account').set('Authorization', `Bearer ${token}`).send({});
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Enter your password to confirm.');
  });

  it('rejects a wrong password and keeps the account', async () => {
    const { token, id } = await register('del-wrong@test.io');
    const res = await request(app)
      .delete('/api/auth/account')
      .set('Authorization', `Bearer ${token}`)
      .send({ password: 'not-my-password' });
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('WRONG_PASSWORD');
    expect(users.findById(id)).toBeTruthy();
  });

  it('deletes the account with its datasets, mappings, profile and events', async () => {
    const { token, id } = await register('del-ok@test.io');
    const auth = { Authorization: `Bearer ${token}` };

    const upload = await request(app)
      .post('/api/datasets')
      .set(auth)
      .attach('file', Buffer.from('a,b\n1,2\n3,4\n'), 'data.csv');
    expect(upload.status).toBe(201);
    const datasetId = upload.body.dataset.id as string;
    db.prepare("INSERT INTO mappings (id, datasetId, environment, config) VALUES ('m-del', ?, 'galaxy', '{}')").run(
      datasetId,
    );
    db.prepare("INSERT INTO cognitive_profiles (id, userId) VALUES ('p-del', ?)").run(id);
    events.create({ userId: id, type: 'view', payload: '{}' });

    expect(count('datasets', 'userId', id)).toBe(1);
    expect(count('analytics_events', 'userId', id)).toBeGreaterThan(0);

    const res = await request(app).delete('/api/auth/account').set(auth).send({ password: 'password123' });
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);

    expect(users.findById(id)).toBeUndefined();
    expect(count('datasets', 'userId', id)).toBe(0);
    expect(count('mappings', 'datasetId', datasetId)).toBe(0);
    expect(count('cognitive_profiles', 'userId', id)).toBe(0);
    expect(count('analytics_events', 'userId', id)).toBe(0);

    // The old token no longer works and the email can sign up again.
    expect((await request(app).get('/api/auth/me').set(auth)).status).toBe(401);
    const login = await request(app).post('/api/auth/login').send({ email: 'del-ok@test.io', password: 'password123' });
    expect(login.status).toBe(401);
    await register('del-ok@test.io');
  });

  it('holds an account with an active paid subscription', async () => {
    const { token, id } = await register('del-paid@test.io');
    users.setSubscription(id, { tier: 'pro', stripeCustomerId: 'cus_test', stripeSubId: 'sub_test' });
    const res = await request(app)
      .delete('/api/auth/account')
      .set('Authorization', `Bearer ${token}`)
      .send({ password: 'password123' });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('SUBSCRIPTION_ACTIVE');
    expect(users.findById(id)).toBeTruthy();
  });
});

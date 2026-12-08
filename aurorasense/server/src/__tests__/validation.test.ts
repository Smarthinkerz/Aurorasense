import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';

const app = createApp();

async function makeUser(email: string) {
  const res = await request(app).post('/api/auth/register').send({ email, password: 'password123' });
  expect(res.status).toBe(201);
  return res.body.token as string;
}

describe('request validation', () => {
  it('returns the friendly message for an invalid email', async () => {
    const res = await request(app).post('/api/auth/register').send({ email: 'not-an-email', password: 'password123' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Enter a valid email address.');
  });

  it('returns the friendly message for a short password', async () => {
    const res = await request(app).post('/api/auth/register').send({ email: 'short@test.io', password: 'abc' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Password needs at least 8 characters.');
  });

  it('rejects login bodies with missing fields', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'x@test.io' });
    expect(res.status).toBe(400);
    expect(typeof res.body.error).toBe('string');
  });

  it('names the missing field in plain words instead of a schema error', async () => {
    const noEmail = await request(app).post('/api/auth/login').send({ password: 'password123' });
    expect(noEmail.status).toBe(400);
    expect(noEmail.body.error).toBe('Enter your email address.');

    const noPassword = await request(app).post('/api/auth/login').send({ email: 'x@test.io' });
    expect(noPassword.status).toBe(400);
    expect(noPassword.body.error).toBe('Enter your password.');
  });

  it('returns a friendly message for a name over 80 characters', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'long-name@test.io', password: 'password123', name: 'a'.repeat(81) });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Keep your name to 80 characters or fewer.');
  });

  it('trims spaces around the email and name before saving', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: '  Trim-Me@Test.io ', password: 'password123', name: '  Dana  ' });
    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe('trim-me@test.io');
    expect(res.body.user.name).toBe('Dana');

    const login = await request(app).post('/api/auth/login').send({ email: 'trim-me@test.io ', password: 'password123' });
    expect(login.status).toBe(200);
  });

  it('falls back to the email name when the name is only spaces', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'blank-name@test.io', password: 'password123', name: '   ' });
    expect(res.status).toBe(201);
    expect(res.body.user.name).toBe('blank-name');
  });

  it('accepts analytics events with an object payload and rejects non object payloads', async () => {
    const token = await makeUser('validation-analytics@test.io');
    const ok = await request(app)
      .post('/api/analytics/events')
      .set('Authorization', `Bearer ${token}`)
      .send({ type: 'view', payload: { env: 'ocean', n: 2 } });
    expect(ok.status).toBeLessThan(300);

    const bad = await request(app)
      .post('/api/analytics/events')
      .set('Authorization', `Bearer ${token}`)
      .send({ type: 'view', payload: 'nope' });
    expect(bad.status).toBe(400);
  });

  it('rejects out of range quiz answers', async () => {
    const token = await makeUser('validation-quiz@test.io');
    const res = await request(app)
      .put('/api/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ answers: [0, 9] });
    expect(res.status).toBe(400);
  });

  it('rejects unknown environments when generating an experience', async () => {
    const token = await makeUser('validation-env@test.io');
    const res = await request(app)
      .post('/api/mappings/generate')
      .set('Authorization', `Bearer ${token}`)
      .send({ datasetId: 'abc', environment: 'jungle' });
    expect(res.status).toBe(400);
  });
});

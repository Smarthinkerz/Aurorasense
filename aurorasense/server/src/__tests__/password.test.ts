import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';

const app = createApp();

async function register(email: string) {
  const res = await request(app).post('/api/auth/register').send({ email, password: 'password123' });
  expect(res.status).toBe(201);
  return res.body.token as string;
}

describe('POST /api/auth/password', () => {
  it('requires a signed in user', async () => {
    const res = await request(app)
      .post('/api/auth/password')
      .send({ currentPassword: 'password123', newPassword: 'newpassword1' });
    expect(res.status).toBe(401);
  });

  it('changes the password so only the new one signs in', async () => {
    const token = await register('pw-change@test.io');
    const res = await request(app)
      .post('/api/auth/password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: 'password123', newPassword: 'newpassword1' });
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(typeof res.body.token).toBe('string');

    const oldLogin = await request(app).post('/api/auth/login').send({ email: 'pw-change@test.io', password: 'password123' });
    expect(oldLogin.status).toBe(401);
    const newLogin = await request(app).post('/api/auth/login').send({ email: 'pw-change@test.io', password: 'newpassword1' });
    expect(newLogin.status).toBe(200);

    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${res.body.token}`);
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe('pw-change@test.io');
  });

  it('rejects a wrong current password and keeps the old one', async () => {
    const token = await register('pw-wrong@test.io');
    const res = await request(app)
      .post('/api/auth/password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: 'notmypassword', newPassword: 'newpassword1' });
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('WRONG_PASSWORD');
    const login = await request(app).post('/api/auth/login').send({ email: 'pw-wrong@test.io', password: 'password123' });
    expect(login.status).toBe(200);
  });

  it('validates the new password', async () => {
    const token = await register('pw-validate@test.io');
    const auth = { Authorization: `Bearer ${token}` };
    const short = await request(app).post('/api/auth/password').set(auth).send({ currentPassword: 'password123', newPassword: 'short' });
    expect(short.status).toBe(400);
    expect(short.body.error).toMatch(/8 characters/);
    const long = await request(app).post('/api/auth/password').set(auth).send({ currentPassword: 'password123', newPassword: 'x'.repeat(201) });
    expect(long.status).toBe(400);
    const same = await request(app).post('/api/auth/password').set(auth).send({ currentPassword: 'password123', newPassword: 'password123' });
    expect(same.status).toBe(400);
    expect(same.body.error).toMatch(/differs/);
    const missing = await request(app).post('/api/auth/password').set(auth).send({ newPassword: 'newpassword1' });
    expect(missing.status).toBe(400);
  });
});

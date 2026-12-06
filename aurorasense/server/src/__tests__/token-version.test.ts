import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { createApp } from '../app.js';

// In process only: supertest against the app and a temp SQLite file; no outbound requests.
const app = createApp();
const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');

async function register(email: string) {
  const res = await request(app).post('/api/auth/register').send({ email, password: 'password123' });
  expect(res.status).toBe(201);
  return { token: res.body.token as string, id: res.body.user.id as string };
}

describe('sessions after a password change', () => {
  it('signs out older tokens while the new one keeps working', async () => {
    const { token: oldToken } = await register('ver-http@test.io');
    // A second device signed in before the change.
    const other = await request(app).post('/api/auth/login').send({ email: 'ver-http@test.io', password: 'password123' });

    const change = await request(app)
      .post('/api/auth/password')
      .set('Authorization', `Bearer ${oldToken}`)
      .send({ currentPassword: 'password123', newPassword: 'newpassword1' });
    expect(change.status).toBe(200);

    for (const stale of [oldToken, other.body.token as string]) {
      const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${stale}`);
      expect(res.status).toBe(401);
      expect(res.body.error).toBe('Session expired. Sign in again.');
    }
    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${change.body.token}`);
    expect(me.status).toBe(200);
  });

  it('accepts tokens issued before versions existed until the password changes', async () => {
    const { id } = await register('ver-legacy@test.io');
    const legacy = jwt.sign({ sub: id, email: 'ver-legacy@test.io', tier: 'free' }, process.env.JWT_SECRET!);
    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${legacy}`);
    expect(res.status).toBe(200);
  });
});

describe('existing databases', () => {
  const dirs: string[] = [];
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
  });

  it('gain the tokenVersion column at boot and keep their users', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-ver-'));
    dirs.push(dir);
    const file = path.join(dir, 'old.db');
    const old = new DatabaseSync(file);
    old.exec(`CREATE TABLE users (
      id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, passwordHash TEXT NOT NULL, name TEXT NOT NULL,
      tier TEXT NOT NULL DEFAULT 'free', stripeCustomerId TEXT, stripeSubId TEXT,
      createdAt TEXT NOT NULL DEFAULT (datetime('now')))`);
    old.prepare("INSERT INTO users (id, email, passwordHash, name) VALUES ('u-old', 'old@test.io', 'x', 'Old')").run();
    old.close();

    vi.stubEnv('DATABASE_URL', `file:${file}`);
    vi.resetModules();
    const fresh = await import('../db.js');
    expect(fresh.users.findById('u-old')?.tokenVersion).toBe(0);
    fresh.users.setPassword('u-old', 'y');
    expect(fresh.users.findById('u-old')?.tokenVersion).toBe(1);
    fresh.db.close();
  });
});

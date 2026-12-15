import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { db, events, users } from '../db.js';
import { handleAsync } from '../middleware/async.js';

// No outbound requests: the app runs in process against an in memory SQLite database.
const app = createApp();

async function register(email: string) {
  const res = await request(app).post('/api/auth/register').send({ email, password: 'password123' });
  expect(res.status).toBe(201);
  return { token: res.body.token as string, id: res.body.user.id as string };
}

const eventCount = (userId: string) =>
  (db.prepare('SELECT COUNT(*) AS n FROM analytics_events WHERE userId = ?').get(userId) as { n: number }).n;

afterEach(() => {
  db.exec('DROP TRIGGER IF EXISTS temp.block_user_delete');
  db.exec('DROP TRIGGER IF EXISTS temp.block_mapping_insert');
});

describe('account deletion is all or nothing', () => {
  it('keeps the account and its events when the account row cannot be removed', async () => {
    const { token, id } = await register('del-rollback@test.io');
    events.create({ userId: id, type: 'studio_opened', payload: '{}' });
    const before = eventCount(id);
    expect(before).toBeGreaterThan(0);

    // Make the second statement of the transaction fail after the events were already deleted.
    db.exec(
      "CREATE TEMP TRIGGER block_user_delete BEFORE DELETE ON main.users BEGIN SELECT RAISE(ABORT, 'blocked for test'); END",
    );

    const res = await request(app)
      .delete('/api/auth/account')
      .set('Authorization', `Bearer ${token}`)
      .send({ password: 'password123' });

    expect(res.status).toBe(500);
    expect(users.findById(id)).toBeTruthy();
    expect(eventCount(id)).toBe(before);

    // The failed attempt left no open transaction behind: the next request deletes normally.
    db.exec('DROP TRIGGER temp.block_user_delete');
    const retry = await request(app)
      .delete('/api/auth/account')
      .set('Authorization', `Bearer ${token}`)
      .send({ password: 'password123' });
    expect(retry.status).toBe(200);
    expect(users.findById(id)).toBeUndefined();
    expect(eventCount(id)).toBe(0);
  });

  it('shows a plain message, not the database error, in production', async () => {
    const { config } = await import('../config.js');
    const previous = config.nodeEnv;
    const { token, id } = await register('del-rollback-prod@test.io');
    db.exec(
      "CREATE TEMP TRIGGER block_user_delete BEFORE DELETE ON main.users BEGIN SELECT RAISE(ABORT, 'blocked for test'); END",
    );
    (config as { nodeEnv: string }).nodeEnv = 'production';
    try {
      const res = await request(app)
        .delete('/api/auth/account')
        .set('Authorization', `Bearer ${token}`)
        .send({ password: 'password123' });
      expect(res.status).toBe(500);
      expect(res.body.error).toBe('Something went wrong. Try again.');
      expect(JSON.stringify(res.body)).not.toContain('blocked for test');
    } finally {
      (config as { nodeEnv: string }).nodeEnv = previous;
    }
    expect(users.findById(id)).toBeTruthy();
  });
});

describe('data export with stored text that is not JSON', () => {
  it('returns the raw text instead of failing the whole export', async () => {
    const { token, id } = await register('export-raw@test.io');
    db.prepare('INSERT INTO analytics_events (id, userId, type, payload) VALUES (?, ?, ?, ?)').run(
      'evt-raw-1',
      id,
      'legacy_event',
      'not json {',
    );

    const res = await request(app).get('/api/auth/export').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    const legacy = (res.body.events as { type: string; payload: unknown }[]).find((e) => e.type === 'legacy_event');
    expect(legacy?.payload).toBe('not json {');
  });
});

describe('a failure inside an async handler', () => {
  it('reaches the error handler instead of leaving the request open', async () => {
    const { token } = await register('generate-fail@test.io');
    const up = await request(app)
      .post('/api/datasets')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Small', sourceType: 'csv', content: 'a,b\n1,2\n3,4\n' });
    expect(up.status).toBe(201);

    db.exec(
      "CREATE TEMP TRIGGER block_mapping_insert BEFORE INSERT ON main.mappings BEGIN SELECT RAISE(ABORT, 'blocked for test'); END",
    );
    const res = await request(app)
      .post('/api/mappings/generate')
      .set('Authorization', `Bearer ${token}`)
      .send({ datasetId: up.body.dataset.id, environment: 'datascape' });
    expect(res.status).toBe(500);
    expect(typeof res.body.error).toBe('string');
  });

  it('handleAsync passes a rejection to next and nothing else', async () => {
    const boom = new Error('boom');
    const next = vi.fn();
    handleAsync(async () => {
      throw boom;
    })({} as never, {} as never, next);
    await new Promise((r) => setImmediate(r));
    expect(next).toHaveBeenCalledWith(boom);

    const ok = vi.fn();
    handleAsync(async () => undefined)({} as never, {} as never, ok);
    await new Promise((r) => setImmediate(r));
    expect(ok).not.toHaveBeenCalled();
  });
});

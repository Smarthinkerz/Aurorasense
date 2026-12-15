import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { io as connect, type Socket } from 'socket.io-client';
import { createApp } from '../app.js';
import { datasets, users } from '../db.js';
import { attachRealtime } from '../realtime.js';
import { signToken } from '../middleware/auth.js';

// Everything runs against a local in-process server on 127.0.0.1; no outbound requests.
const app = createApp();
const server = http.createServer(app);
let realtime: ReturnType<typeof attachRealtime>;
let url = '';
const sockets: Socket[] = [];

const CSV = `month,revenue\n2026-01,100\n2026-02,140\n2026-03,120`;

beforeAll(async () => {
  realtime = attachRealtime(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  for (const s of sockets) s.disconnect();
  realtime.close();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

async function makeUserWithDataset(email: string) {
  const reg = await request(app).post('/api/auth/register').send({ email, password: 'password123' });
  const token = reg.body.token as string;
  const up = await request(app)
    .post('/api/datasets')
    .set('Authorization', `Bearer ${token}`)
    .send({ name: 'Series', sourceType: 'csv', content: CSV });
  return { token, userId: reg.body.user.id as string, datasetId: up.body.dataset.id as string };
}

function open(token?: string): Socket {
  const s = connect(url, { auth: token ? { token } : {}, transports: ['websocket'], reconnection: false });
  sockets.push(s);
  return s;
}

function nextEvent(s: Socket, names: string[]): Promise<{ name: string; data: unknown }> {
  return new Promise((resolve) => {
    for (const name of names) s.once(name, (data: unknown) => resolve({ name, data }));
  });
}

describe('realtime socket auth', () => {
  it('rejects a token issued before the password was changed', async () => {
    const reg = await request(app).post('/api/auth/register').send({ email: 'rt-pw@test.io', password: 'password123' });
    const oldToken = reg.body.token as string;
    const change = await request(app)
      .post('/api/auth/password')
      .set('Authorization', `Bearer ${oldToken}`)
      .send({ currentPassword: 'password123', newPassword: 'newpassword1' });
    expect(change.status).toBe(200);

    const stale = open(oldToken);
    expect((await nextEvent(stale, ['connect', 'connect_error'])).name).toBe('connect_error');
    const fresh = open(change.body.token);
    expect((await nextEvent(fresh, ['connect', 'connect_error'])).name).toBe('connect');
  });

  it('rejects connections without a token', async () => {
    const s = open();
    const evt = await nextEvent(s, ['connect', 'connect_error']);
    expect(evt.name).toBe('connect_error');
  });

  it('rejects a validly signed token for an account that no longer exists', async () => {
    const s = open(signToken({ id: 'c-does-not-exist', email: 'ghost@test.io', tier: 'enterprise', tokenVersion: 0 }));
    const evt = await nextEvent(s, ['connect', 'connect_error']);
    expect(evt.name).toBe('connect_error');
  });

  it('uses the current database tier, not the tier baked into the token', async () => {
    const { userId, datasetId } = await makeUserWithDataset('rt-downgraded@test.io');
    // Token claims Pro, but the account in the database is on Free.
    const s = open(signToken({ id: userId, email: 'rt-downgraded@test.io', tier: 'pro', tokenVersion: 0 }));
    await nextEvent(s, ['connect']);
    s.emit('stream:join', { datasetId });
    const evt = await nextEvent(s, ['stream:error', 'stream:tick']);
    expect(evt.name).toBe('stream:error');
  });

  it('streams ticks for a Pro account that owns the dataset, and not for another user', async () => {
    const owner = await makeUserWithDataset('rt-pro@test.io');
    users.setSubscription(owner.userId, { tier: 'pro' });
    const s = open(owner.token);
    await nextEvent(s, ['connect']);
    s.emit('stream:join', { datasetId: owner.datasetId });
    const evt = await nextEvent(s, ['stream:error', 'stream:tick']);
    expect(evt.name).toBe('stream:tick');
    expect(evt.data).toMatchObject({ datasetId: owner.datasetId });

    const other = await makeUserWithDataset('rt-other@test.io');
    users.setSubscription(other.userId, { tier: 'pro' });
    const s2 = open(other.token);
    await nextEvent(s2, ['connect']);
    s2.emit('stream:join', { datasetId: owner.datasetId });
    const evt2 = await nextEvent(s2, ['stream:error', 'stream:tick']);
    expect(evt2.name).toBe('stream:error');
    expect(evt2.data).toMatchObject({ error: 'Dataset not found.' });
  });
});

describe('analytics payload cap', () => {
  it('rejects oversized event payloads', async () => {
    const { token } = await makeUserWithDataset('rt-analytics@test.io');
    const res = await request(app)
      .post('/api/analytics/events')
      .set('Authorization', `Bearer ${token}`)
      .send({ type: 'spam', payload: { blob: 'x'.repeat(10_000) } });
    expect(res.status).toBe(413);
  });
});

describe('stream lifecycle', () => {
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

  it('stops the simulator when the last listener sends stream:leave', async () => {
    const owner = await makeUserWithDataset('rt-leave@test.io');
    users.setSubscription(owner.userId, { tier: 'pro' });
    const before = realtime.activeStreams();

    const a = open(owner.token);
    const b = open(owner.token);
    await Promise.all([nextEvent(a, ['connect']), nextEvent(b, ['connect'])]);
    a.emit('stream:join', { datasetId: owner.datasetId });
    await nextEvent(a, ['stream:tick']);
    b.emit('stream:join', owner.datasetId);
    await nextEvent(b, ['stream:tick']);
    expect(realtime.activeStreams()).toBe(before + 1);

    // One listener leaving keeps the stream alive for the other.
    a.emit('stream:leave', { datasetId: owner.datasetId });
    await wait(150);
    expect(realtime.activeStreams()).toBe(before + 1);

    b.emit('stream:leave', owner.datasetId);
    await wait(150);
    expect(realtime.activeStreams()).toBe(before);
  });

  it('stops the simulator when the last listener disconnects', async () => {
    const owner = await makeUserWithDataset('rt-disconnect@test.io');
    users.setSubscription(owner.userId, { tier: 'pro' });
    const before = realtime.activeStreams();
    const s = open(owner.token);
    await nextEvent(s, ['connect']);
    s.emit('stream:join', { datasetId: owner.datasetId });
    await nextEvent(s, ['stream:tick']);
    expect(realtime.activeStreams()).toBe(before + 1);
    s.disconnect();
    await wait(300);
    expect(realtime.activeStreams()).toBe(before);
  });
});

describe('stream request validation', () => {
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

  it('rejects a token that is not a valid signature', async () => {
    const s = open('not-a-real-token');
    const evt = await nextEvent(s, ['connect', 'connect_error']);
    expect(evt.name).toBe('connect_error');
  });

  it('answers malformed join payloads with an error', async () => {
    const owner = await makeUserWithDataset('rt-invalid@test.io');
    users.setSubscription(owner.userId, { tier: 'pro' });
    const s = open(owner.token);
    await nextEvent(s, ['connect']);
    for (const bad of [42, '', 'x'.repeat(80), { datasetId: 'x'.repeat(80) }, { other: 'field' }, null]) {
      s.emit('stream:join', bad);
      const evt = await nextEvent(s, ['stream:error', 'stream:tick']);
      expect(evt).toEqual({ name: 'stream:error', data: { error: 'Live data could not start. Reload the page and try again.' } });
    }
  });

  it('ignores malformed leave payloads and keeps the stream running', async () => {
    const owner = await makeUserWithDataset('rt-badleave@test.io');
    users.setSubscription(owner.userId, { tier: 'pro' });
    const before = realtime.activeStreams();
    const s = open(owner.token);
    await nextEvent(s, ['connect']);
    s.emit('stream:join', owner.datasetId);
    await nextEvent(s, ['stream:tick']);
    s.emit('stream:leave', 123);
    s.emit('stream:leave', { nope: true });
    await wait(150);
    expect(realtime.activeStreams()).toBe(before + 1);
    s.emit('stream:leave', owner.datasetId);
    await wait(150);
    expect(realtime.activeStreams()).toBe(before);
  });

  it('reports a generic error when starting the stream fails', async () => {
    const owner = await makeUserWithDataset('rt-failure@test.io');
    users.setSubscription(owner.userId, { tier: 'pro' });
    // Fail only lookups for this test's dataset: streams still open from
    // earlier tests revalidate on a timer and also call findForUser, so a
    // one shot mock could be used up by them before this join runs.
    const realFind = datasets.findForUser.bind(datasets);
    const spy = vi.spyOn(datasets, 'findForUser').mockImplementation((id, userId) => {
      if (id === owner.datasetId) throw new Error('database unavailable');
      return realFind(id, userId);
    });
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const s = open(owner.token);
      await nextEvent(s, ['connect']);
      s.emit('stream:join', { datasetId: owner.datasetId });
      const evt = await nextEvent(s, ['stream:error', 'stream:tick']);
      expect(evt).toEqual({ name: 'stream:error', data: { error: 'Live data could not start. Try again in a moment.' } });
      expect(quiet).toHaveBeenCalled();
    } finally {
      spy.mockRestore();
      quiet.mockRestore();
    }
  });
});

describe('stream revalidation', () => {
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

  async function liveOwner(email: string) {
    const owner = await makeUserWithDataset(email);
    users.setSubscription(owner.userId, { tier: 'pro' });
    const s = open(owner.token);
    await nextEvent(s, ['connect']);
    s.emit('stream:join', { datasetId: owner.datasetId });
    await nextEvent(s, ['stream:tick']);
    return { ...owner, s };
  }

  it('stops sending and explains when the dataset is deleted', async () => {
    const before = realtime.activeStreams();
    const { token, datasetId, s } = await liveOwner('rt-deleted-ds@test.io');
    expect(realtime.activeStreams()).toBe(before + 1);
    const del = await request(app).delete(`/api/datasets/${datasetId}`).set('Authorization', `Bearer ${token}`);
    expect(del.status).toBeLessThan(300);
    const evt = await nextEvent(s, ['stream:error']);
    expect(evt.data).toEqual({ error: 'This dataset was deleted, so its live data stopped.' });
    await wait(50);
    expect(realtime.activeStreams()).toBe(before);
  });

  it('stops sending when the plan no longer includes live data', async () => {
    const before = realtime.activeStreams();
    const { userId, s } = await liveOwner('rt-downgrade-live@test.io');
    users.setSubscription(userId, { tier: 'free' });
    const evt = await nextEvent(s, ['stream:error']);
    expect(evt.data).toEqual({ error: 'Real-time streams are a Pro feature.' });
    await wait(50);
    expect(realtime.activeStreams()).toBe(before);
    const ticks: unknown[] = [];
    s.on('stream:tick', (t) => ticks.push(t));
    await wait(1200);
    expect(ticks).toHaveLength(0);
  });

  it('stops sending when the account no longer exists', async () => {
    const before = realtime.activeStreams();
    const { userId, s } = await liveOwner('rt-gone@test.io');
    const original = users.findById;
    const spy = vi.spyOn(users, 'findById').mockImplementation((id: string) => (id === userId ? undefined : original(id)));
    try {
      const evt = await nextEvent(s, ['stream:error']);
      expect(evt.data).toEqual({ error: 'Your session has ended. Sign in again to use live data.' });
    } finally {
      spy.mockRestore();
    }
    await wait(50);
    expect(realtime.activeStreams()).toBe(before);
  });
});

describe('stream join rate limit', () => {
  it('refuses join requests beyond the limit with a plain message', async () => {
    const owner = await makeUserWithDataset('rt-flood@test.io');
    const s = open(owner.token);
    await nextEvent(s, ['connect']);
    const errors: unknown[] = [];
    s.on('stream:error', (e) => errors.push(e));
    for (let i = 0; i < 12; i++) s.emit('stream:join', { datasetId: owner.datasetId });
    await new Promise((r) => setTimeout(r, 300));
    expect(errors).toHaveLength(12);
    // Free account: the first ten are answered with the plan message, the rest are throttled.
    expect(errors.slice(0, 10).every((e) => (e as { error: string }).error === 'Real-time streams are a Pro feature.')).toBe(true);
    expect(errors.slice(10)).toEqual([
      { error: 'Too many live data requests. Wait a few seconds and try again.' },
      { error: 'Too many live data requests. Wait a few seconds and try again.' },
    ]);
  });
});

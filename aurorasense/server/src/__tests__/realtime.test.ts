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
      expect(evt).toEqual({ name: 'stream:error', data: { error: 'Invalid stream request.' } });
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
    const spy = vi.spyOn(datasets, 'findForUser').mockImplementationOnce(() => {
      throw new Error('database unavailable');
    });
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const s = open(owner.token);
      await nextEvent(s, ['connect']);
      s.emit('stream:join', { datasetId: owner.datasetId });
      const evt = await nextEvent(s, ['stream:error', 'stream:tick']);
      expect(evt).toEqual({ name: 'stream:error', data: { error: 'Could not start the stream.' } });
      expect(quiet).toHaveBeenCalled();
    } finally {
      spy.mockRestore();
      quiet.mockRestore();
    }
  });
});

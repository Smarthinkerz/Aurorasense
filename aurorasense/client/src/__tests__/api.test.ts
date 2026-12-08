import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, OFFLINE_MESSAGE, SERVER_DOWN_MESSAGE, TOO_LARGE_MESSAGE, TOO_MANY_REQUESTS_MESSAGE } from '../lib/api';

// fetch is replaced for every test; nothing leaves the process.
const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function caught(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    return e as ApiError;
  }
  throw new Error('expected the request to fail');
}

describe('api error messages', () => {
  it('replaces the browser network error with a plain message', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    const err = await caught(api.post('/auth/login', { email: 'a@b.io', password: 'x' }));
    expect(err).toBeInstanceOf(ApiError);
    expect(err.message).toBe(OFFLINE_MESSAGE);
    expect(err.status).toBe(0);
    expect(err.code).toBe('NETWORK');
  });

  it('covers uploads and deletes too', async () => {
    fetchMock.mockRejectedValue(new TypeError('Load failed'));
    expect((await caught(api.upload('/datasets', new FormData()))).message).toBe(OFFLINE_MESSAGE);
    expect((await caught(api.del('/datasets/1'))).message).toBe(OFFLINE_MESSAGE);
    expect((await caught(api.get('/auth/me'))).message).toBe(OFFLINE_MESSAGE);
    expect((await caught(api.put('/profile', {}))).message).toBe(OFFLINE_MESSAGE);
  });

  it('uses a plain message when a proxy answers 502 with an HTML page', async () => {
    fetchMock.mockResolvedValue(new Response('<html>Bad gateway</html>', { status: 502, headers: { 'content-type': 'text/html' } }));
    const err = await caught(api.get('/auth/me'));
    expect(err.message).toBe(SERVER_DOWN_MESSAGE);
    expect(err.status).toBe(502);
  });

  it('does not crash on a JSON content type with a broken body', async () => {
    fetchMock.mockResolvedValue(new Response('not json', { status: 500, headers: { 'content-type': 'application/json' } }));
    expect((await caught(api.get('/auth/me'))).message).toBe(SERVER_DOWN_MESSAGE);
  });

  it('keeps the server message and code when the server sends one', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: 'Email or password is incorrect.', code: 'X' }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      }),
    );
    const err = await caught(api.post('/auth/login', {}));
    expect(err.message).toBe('Email or password is incorrect.');
    expect(err.code).toBe('X');
  });

  it('returns the parsed body on success', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } }));
    await expect(api.get('/health')).resolves.toEqual({ ok: true });
  });

  it('shows the server rate limit message and code', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: 'Too many failed sign in attempts.', code: 'RATE_LIMIT' }), {
        status: 429,
        headers: { 'content-type': 'application/json' },
      }),
    );
    const err = await caught(api.post('/auth/login', {}));
    expect(err.message).toBe('Too many failed sign in attempts.');
    expect(err.code).toBe('RATE_LIMIT');
  });

  it('uses a plain message for a 429 without JSON, such as from a proxy', async () => {
    fetchMock.mockResolvedValue(new Response('Too Many Requests', { status: 429, headers: { 'content-type': 'text/plain' } }));
    const err = await caught(api.post('/mappings/generate', {}));
    expect(err.message).toBe(TOO_MANY_REQUESTS_MESSAGE);
    expect(err.code).toBe('RATE_LIMIT');
  });

  it('uses a plain message for a 413 without JSON', async () => {
    fetchMock.mockResolvedValue(new Response('<html>413</html>', { status: 413, headers: { 'content-type': 'text/html' } }));
    expect((await caught(api.post('/datasets', {}))).message).toBe(TOO_LARGE_MESSAGE);
  });
});

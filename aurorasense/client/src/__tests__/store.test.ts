import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// All network calls go to this mock; nothing leaves the process.
type Call = { url: string; init?: RequestInit };
let calls: Call[] = [];
let responder: (url: string, init?: RequestInit) => { status: number; body: unknown };

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function memoryStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  };
}

beforeEach(() => {
  calls = [];
  responder = () => ({ status: 200, body: {} });
  vi.stubGlobal('localStorage', memoryStorage());
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      const r = responder(url, init);
      return jsonResponse(r.status, r.body);
    }),
  );
  vi.resetModules();
});

afterEach(() => vi.unstubAllGlobals());

const load = async () => {
  const api = await import('../lib/api');
  const store = await import('../store');
  return { ...api, ...store };
};

describe('api client', () => {
  it('sends the stored token as a bearer header', async () => {
    const { api, tokenStore } = await load();
    tokenStore.set('tok123');
    await api.get('/datasets');
    expect(calls[0].url).toBe('/api/datasets');
    expect((calls[0].init?.headers as Record<string, string>).Authorization).toBe('Bearer tok123');
  });

  it('sends no auth header without a token', async () => {
    const { api } = await load();
    await api.post('/auth/login', { email: 'a@b.c' });
    const h = calls[0].init?.headers as Record<string, string>;
    expect(h.Authorization).toBeUndefined();
    expect(h['Content-Type']).toBe('application/json');
  });

  it('raises ApiError with the server message and code', async () => {
    const { api, ApiError } = await load();
    responder = () => ({ status: 402, body: { error: 'Upload limit reached.', code: 'quota' } });
    const err = await api.get('/datasets').catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(402);
    expect(err.message).toBe('Upload limit reached.');
    expect(err.code).toBe('quota');
  });
});

describe('auth store', () => {
  it('is ready without calling the API when there is no token', async () => {
    const { useAuth } = await load();
    await useAuth.getState().loadSession();
    expect(useAuth.getState().ready).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it('clears an expired token', async () => {
    const { useAuth, tokenStore } = await load();
    tokenStore.set('stale');
    responder = () => ({ status: 401, body: { error: 'Invalid token.' } });
    await useAuth.getState().loadSession();
    expect(tokenStore.get()).toBeNull();
    expect(useAuth.getState().user).toBeNull();
    expect(useAuth.getState().ready).toBe(true);
  });
});

describe('studio store', () => {
  it('does nothing on generate with no dataset selected', async () => {
    const { useStudio } = await load();
    await useStudio.getState().generate();
    expect(calls).toHaveLength(0);
  });

  it('generates a mapping for the active dataset and environment, then records a view', async () => {
    const { useStudio } = await load();
    const mapping = { points: [] };
    responder = (url) => (url.endsWith('/mappings/generate') ? { status: 200, body: { mapping } } : { status: 200, body: {} });
    useStudio.setState({ activeDatasetId: 'd1', activeEnvironment: 'datascape' });
    await useStudio.getState().generate();
    expect(JSON.parse(calls[0].init?.body as string)).toEqual({ datasetId: 'd1', environment: 'datascape' });
    expect(useStudio.getState().mapping).toEqual(mapping);
    expect(useStudio.getState().generating).toBe(false);
    expect(calls[1].url).toBe('/api/analytics/events');
    expect(JSON.parse(calls[1].init?.body as string).type).toBe('scene_view');
  });

  it('shows the server error when generation fails', async () => {
    const { useStudio } = await load();
    responder = () => ({ status: 403, body: { error: 'This environment needs Pro.' } });
    useStudio.setState({ activeDatasetId: 'd1' });
    await useStudio.getState().generate();
    expect(useStudio.getState().error).toBe('This environment needs Pro.');
    expect(useStudio.getState().generating).toBe(false);
    expect(useStudio.getState().mapping).toBeNull();
  });

  it('shows the rate limit message when scene generation is limited', async () => {
    const { useStudio } = await load();
    responder = () => ({ status: 429, body: { error: 'You are generating scenes very quickly. Wait a minute and try again.', code: 'RATE_LIMIT' } });
    useStudio.setState({ activeDatasetId: 'd1' });
    await useStudio.getState().generate();
    expect(useStudio.getState().error).toBe('You are generating scenes very quickly. Wait a minute and try again.');
    expect(useStudio.getState().generating).toBe(false);
  });

  it('selects the next dataset and clears the scene when the active one is removed', async () => {
    const { useStudio } = await load();
    useStudio.setState({
      datasets: [{ id: 'd1' }, { id: 'd2' }] as never,
      activeDatasetId: 'd1',
      mapping: { points: [] } as never,
    });
    await useStudio.getState().removeDataset('d1');
    expect(calls[0].url).toBe('/api/datasets/d1');
    expect(calls[0].init?.method).toBe('DELETE');
    expect(useStudio.getState().activeDatasetId).toBe('d2');
    expect(useStudio.getState().mapping).toBeNull();
  });

  it('keeps the scene when another dataset is removed', async () => {
    const { useStudio } = await load();
    const mapping = { points: [] } as never;
    useStudio.setState({ datasets: [{ id: 'd1' }, { id: 'd2' }] as never, activeDatasetId: 'd1', mapping });
    await useStudio.getState().removeDataset('d2');
    expect(useStudio.getState().activeDatasetId).toBe('d1');
    expect(useStudio.getState().mapping).toBe(mapping);
  });
});

const TOKEN_KEY = 'aurorasense.token';

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t: string) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const OFFLINE_MESSAGE = 'Could not reach AuroraSense. Check your connection and try again.';
export const SERVER_DOWN_MESSAGE = 'AuroraSense is not responding right now. Please try again in a moment.';
export const TOO_MANY_REQUESTS_MESSAGE = 'Too many requests in a short time. Wait a minute and try again.';
export const TOO_LARGE_MESSAGE = 'That request is too large. Shorten it and try again.';

/** Used only when the server or a proxy answers without a JSON message. */
function fallbackMessage(status: number): string {
  if (status >= 500) return SERVER_DOWN_MESSAGE;
  if (status === 429) return TOO_MANY_REQUESTS_MESSAGE;
  if (status === 413) return TOO_LARGE_MESSAGE;
  return `Request failed (${status}).`;
}

async function handle(res: Response) {
  const isJson = res.headers.get('content-type')?.includes('application/json');
  const body = isJson ? await res.json().catch(() => null) : null;
  if (!res.ok) {
    const code = body?.code ?? (res.status === 429 ? 'RATE_LIMIT' : undefined);
    throw new ApiError(res.status, body?.error || fallbackMessage(res.status), code);
  }
  return body;
}

// fetch rejects with a browser specific TypeError ("Failed to fetch", "Load failed") when the
// network is down or the server cannot be reached. Customers see the message, so replace it.
function send(path: string, init?: RequestInit) {
  return fetch(`/api${path}`, init).then(handle, (err: unknown) => {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new ApiError(0, OFFLINE_MESSAGE, 'NETWORK');
  });
}

function headers(json = true): HeadersInit {
  const h: Record<string, string> = {};
  if (json) h['Content-Type'] = 'application/json';
  const token = tokenStore.get();
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

export const api = {
  get: (path: string) => send(path, { headers: headers(false) }),
  post: (path: string, body?: unknown) =>
    send(path, { method: 'POST', headers: headers(), body: JSON.stringify(body ?? {}) }),
  put: (path: string, body?: unknown) =>
    send(path, { method: 'PUT', headers: headers(), body: JSON.stringify(body ?? {}) }),
  del: (path: string, body?: unknown) =>
    send(
      path,
      body === undefined
        ? { method: 'DELETE', headers: headers(false) }
        : { method: 'DELETE', headers: headers(), body: JSON.stringify(body) },
    ),
  upload: (path: string, form: FormData) => send(path, { method: 'POST', headers: headers(false), body: form }),
};

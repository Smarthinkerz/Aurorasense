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

async function handle(res: Response) {
  const isJson = res.headers.get('content-type')?.includes('application/json');
  const body = isJson ? await res.json() : null;
  if (!res.ok) {
    throw new ApiError(res.status, body?.error || `Request failed (${res.status}).`, body?.code);
  }
  return body;
}

function headers(json = true): HeadersInit {
  const h: Record<string, string> = {};
  if (json) h['Content-Type'] = 'application/json';
  const token = tokenStore.get();
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

export const api = {
  get: (path: string) => fetch(`/api${path}`, { headers: headers(false) }).then(handle),
  post: (path: string, body?: unknown) =>
    fetch(`/api${path}`, { method: 'POST', headers: headers(), body: JSON.stringify(body ?? {}) }).then(handle),
  put: (path: string, body?: unknown) =>
    fetch(`/api${path}`, { method: 'PUT', headers: headers(), body: JSON.stringify(body ?? {}) }).then(handle),
  del: (path: string, body?: unknown) =>
    fetch(
      `/api${path}`,
      body === undefined
        ? { method: 'DELETE', headers: headers(false) }
        : { method: 'DELETE', headers: headers(), body: JSON.stringify(body) },
    ).then(handle),
  upload: (path: string, form: FormData) =>
    fetch(`/api${path}`, { method: 'POST', headers: headers(false), body: form }).then(handle),
};

import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript helper shared with scripts/smoke.mjs
import { AXE_TAGS, axeProblems, isLocalUrl, isProblemMessage, oversizedCsv, smokeServerEnv, SMOKE_CSV, smokeXlsx } from '../../../scripts/smoke-lib.mjs';
import { readXlsx } from '../services/xlsx.js';

describe('browser smoke helpers', () => {
  it('lets only local and inline URLs through', () => {
    for (const u of ['http://localhost:4000/', 'http://127.0.0.1:5173/api/health', 'ws://localhost:4000/socket.io/', 'http://[::1]:4000/', 'blob:http://localhost:4000/abc', 'data:image/png;base64,AA', 'about:blank']) {
      expect(isLocalUrl(u), u).toBe(true);
    }
    for (const u of ['https://fonts.googleapis.com/css2', 'https://api.stripe.com/v1/checkout', 'https://api.openai.com/v1/chat', 'http://localhost.evil.example/', 'not a url', 'file:///etc/passwd']) {
      expect(isLocalUrl(u), u).toBe(false);
    }
  });

  it('flags console errors and any CSP message', () => {
    expect(isProblemMessage('error', 'Failed to load resource')).toBe(true);
    expect(isProblemMessage('warning', "Refused to create a worker because it violates the following Content Security Policy directive")).toBe(true);
    expect(isProblemMessage('log', 'AuroraSense ready')).toBe(false);
    expect(isProblemMessage('warning', 'THREE.WebGLRenderer: something minor')).toBe(false);
  });

  it('runs the server in production with payments and narration switched off', () => {
    const env = smokeServerEnv({ PATH: '/bin', STRIPE_SECRET_KEY: 'from-shell', OPENAI_API_KEY: 'from-shell' }, { port: 4321, dataDir: '/tmp/x', secret: 's' });
    expect(env).toMatchObject({
      PATH: '/bin',
      NODE_ENV: 'production',
      PORT: '4321',
      CLIENT_ORIGIN: 'http://localhost:4321',
      DATABASE_URL: '/tmp/x/smoke.db',
      JWT_SECRET: 's',
      STRIPE_SECRET_KEY: '',
      STRIPE_WEBHOOK_SECRET: '',
      OPENAI_API_KEY: '',
    });
  });

  it('uses a dataset with a label, a number and a category column', () => {
    const [header, ...rows] = SMOKE_CSV.trim().split('\n');
    expect(header).toBe('city,sales,region');
    expect(rows.length).toBeGreaterThanOrEqual(5);
    for (const r of rows) expect(Number.isFinite(Number(r.split(',')[1]))).toBe(true);
  });
});

describe('accessibility pass helpers', () => {
  it('checks WCAG levels A and AA up to 2.2', () => {
    expect(AXE_TAGS).toEqual(expect.arrayContaining(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']));
  });

  it('writes one readable line per violation', () => {
    const lines = axeProblems('/studio', [
      { id: 'button-name', impact: 'critical', help: 'Buttons must have discernible text', nodes: [{ target: ['body > button'] }, { target: ['#x'] }] },
      { id: 'color-contrast', impact: 'serious', help: 'Elements must meet contrast', nodes: [] },
    ]);
    expect(lines).toEqual([
      'accessibility on /studio: button-name (critical) on 2 element(s), first body > button: Buttons must have discernible text',
      'accessibility on /studio: color-contrast (serious) on 0 element(s), first unknown element: Elements must meet contrast',
    ]);
  });

  it('reports nothing for a clean page', () => {
    expect(axeProblems('/', [])).toEqual([]);
    expect(axeProblems('/', undefined)).toEqual([]);
  });

  it('builds a real workbook the server reads as the smoke rows', () => {
    const { records, truncated } = readXlsx(smokeXlsx(), 100);
    expect(truncated).toBe(false);
    const [, ...lines] = SMOKE_CSV.trim().split('\n');
    expect(records).toEqual(
      lines.map((l: string) => {
        const [city, sales, region] = l.split(',');
        return { city, sales, region };
      }),
    );
  });

  it('builds a CSV just over the upload limit', () => {
    const limit = 10 * 1024 * 1024;
    const csv = oversizedCsv(limit);
    expect(csv.length).toBeGreaterThan(limit);
    expect(csv.length).toBeLessThan(limit + 4096);
    expect(csv.startsWith('city,sales,region\n')).toBe(true);
  });
});

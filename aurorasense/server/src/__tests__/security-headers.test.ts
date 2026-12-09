import { afterEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { config } from '../config.js';

const originalEnv = config.nodeEnv;
afterEach(() => {
  config.nodeEnv = originalEnv;
});

function productionApp() {
  config.nodeEnv = 'production';
  return createApp();
}

function directives(csp: string): Record<string, string[]> {
  return Object.fromEntries(
    csp
      .split(';')
      .map((d) => d.trim().split(/\s+/))
      .filter((parts) => parts[0])
      .map(([name, ...values]) => [name, values]),
  );
}

describe('security headers', () => {
  it('sends a content security policy in production that keeps scripts on this origin', async () => {
    const res = await request(productionApp()).get('/api/health');
    const csp = directives(res.headers['content-security-policy']);
    expect(csp['default-src']).toEqual(["'self'"]);
    expect(csp['script-src']).toEqual(["'self'"]);
    expect(csp['object-src']).toEqual(["'none'"]);
    expect(csp['frame-ancestors']).toEqual(["'self'"]);
  });

  it('lets the audio clock start its blob: worker in production', async () => {
    const res = await request(productionApp()).get('/api/health');
    const csp = directives(res.headers['content-security-policy']);
    expect(csp['worker-src']).toEqual(["'self'", 'blob:']);
    // blob: is allowed for workers only, never for ordinary scripts.
    expect(csp['script-src']).not.toContain('blob:');
  });

  it('allows the Google Fonts stylesheet and font files the pages load', async () => {
    const res = await request(productionApp()).get('/api/health');
    const csp = directives(res.headers['content-security-policy']);
    expect(csp['style-src']).toContain('https:');
    expect(csp['font-src']).toContain('https:');
  });

  it('sends no content security policy in development so the dev server can hot reload', async () => {
    config.nodeEnv = 'development';
    const res = await request(createApp()).get('/api/health');
    expect(res.headers['content-security-policy']).toBeUndefined();
  });

  it('sets the other hardening headers and hides the framework', async () => {
    const res = await request(productionApp()).get('/api/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['strict-transport-security']).toMatch(/max-age=\d+/);
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});

describe('CORS', () => {
  it('only names the configured client origin, whoever asks', async () => {
    const app = createApp();
    const own = await request(app).get('/api/health').set('Origin', config.clientOrigin);
    expect(own.headers['access-control-allow-origin']).toBe(config.clientOrigin);
    expect(own.headers['access-control-allow-credentials']).toBe('true');

    const stranger = await request(app).get('/api/health').set('Origin', 'https://attacker.example');
    expect(stranger.headers['access-control-allow-origin']).toBe(config.clientOrigin);
    expect(stranger.headers['access-control-allow-origin']).not.toBe('https://attacker.example');
    expect(stranger.headers['access-control-allow-origin']).not.toBe('*');
  });

  it('answers a preflight from another site without allowing it', async () => {
    const res = await request(createApp())
      .options('/api/datasets')
      .set('Origin', 'https://attacker.example')
      .set('Access-Control-Request-Method', 'DELETE');
    expect(res.headers['access-control-allow-origin']).not.toBe('https://attacker.example');
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { datasets } from '../db.js';
import { ParseError, parseCsv, parseJson, parseText } from '../services/parser.js';

const app = createApp();

async function makeUser(email: string) {
  const res = await request(app).post('/api/auth/register').send({ email, password: 'password123' });
  expect(res.status).toBe(201);
  return res.body.token as string;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('upload error messages', () => {
  it('parser problems are ParseErrors with plain messages', () => {
    expect(() => parseJson('{oops', 100)).toThrow(ParseError);
    expect(() => parseText('   ', 100)).toThrow(ParseError);
    expect(() => parseCsv('a,b\n"x,1\n2,3', 100)).toThrow(ParseError);
  });

  it('a storage failure returns a plain 500 and never shows the internal error text', async () => {
    const token = await makeUser('save-fails@test.io');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(datasets, 'create').mockImplementation(() => {
      throw new Error('SQLITE_FULL: database or disk is full at /srv/data/aurora.db');
    });
    const res = await request(app)
      .post('/api/datasets')
      .set('Authorization', `Bearer ${token}`)
      .send({ content: 'city,sales\nMuscat,120\nSohar,80\n', sourceType: 'csv' });
    expect(res.status).toBe(500);
    expect(res.body.error).toBe('Your data was read but could not be saved. Try again in a moment.');
    expect(JSON.stringify(res.body)).not.toMatch(/SQLITE|disk|\/srv/);
  });

  it('data problems still return 422 with the plain parser message', async () => {
    const token = await makeUser('bad-json@test.io');
    const res = await request(app)
      .post('/api/datasets')
      .set('Authorization', `Bearer ${token}`)
      .send({ content: '{oops', sourceType: 'json' });
    expect(res.status).toBe(422);
    expect(res.body.error).toBe(
      "Couldn't read that data: That is not valid JSON. Check for missing quotes, commas or brackets.",
    );
  });
});

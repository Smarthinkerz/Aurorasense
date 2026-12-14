import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { uploadLimitLabel } from '../config.js';
import { csvErrorMessage, parseCsv } from '../services/parser.js';

const app = createApp();

async function makeUser(email: string) {
  const res = await request(app).post('/api/auth/register').send({ email, password: 'password123' });
  expect(res.status).toBe(201);
  return res.body.token as string;
}

// Words from the csv-parse and zod default messages that customers should never see.
const TECHNICAL = /record delimiter|trimable|Invalid option|Too big|expected string|received undefined/i;

describe('plain CSV error messages', () => {
  it('explains an unclosed quote with the line number', () => {
    expect(() => parseCsv('a,b\n"x,1\n2,3', 100)).toThrow(
      'A quoted value never closes on line 3. Check for a missing quote mark.',
    );
  });

  it('explains a stray quote without the library wording', () => {
    let message = '';
    try {
      parseCsv('a,b\n1,"2"x\n', 100);
    } catch (err) {
      message = (err as Error).message;
    }
    expect(message).toBe(
      'A quote mark is in an unexpected place on line 2. Put quotes around the whole value or remove them.',
    );
    expect(message).not.toMatch(TECHNICAL);
  });

  it('falls back to a general sentence for unknown errors', () => {
    expect(csvErrorMessage(new Error('boom'))).toBe(
      'That data could not be read as a table. Check that every row uses the same separator.',
    );
    expect(csvErrorMessage(undefined)).toMatch(/could not be read as a table/);
  });

  it('returns the plain sentence from the upload route', async () => {
    const token = await makeUser('csv-errors@test.io');
    const res = await request(app)
      .post('/api/datasets')
      .set('Authorization', `Bearer ${token}`)
      .send({ content: 'a,b\n"x,1\n2,3', sourceType: 'csv' });
    expect(res.status).toBe(422);
    expect(res.body.error).toBe(
      "Couldn't read that data: A quoted value never closes on line 3. Check for a missing quote mark.",
    );
  });
});

describe('plain validation messages on uploads and mappings', () => {
  it('names the dataset name limit', async () => {
    const token = await makeUser('long-name@test.io');
    const res = await request(app)
      .post('/api/datasets')
      .set('Authorization', `Bearer ${token}`)
      .send({ content: 'a\n1', name: 'x'.repeat(121) });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Keep the dataset name to 120 characters or fewer.');
  });

  it('names the accepted data types', async () => {
    const token = await makeUser('bad-type@test.io');
    const res = await request(app)
      .post('/api/datasets')
      .set('Authorization', `Bearer ${token}`)
      .send({ content: 'a\n1', sourceType: 'xlsx' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Choose CSV, JSON or text as the data type.');
  });

  it('asks for a dataset and a listed environment when generating', async () => {
    const token = await makeUser('mapping-errors@test.io');
    const noDataset = await request(app)
      .post('/api/mappings/generate')
      .set('Authorization', `Bearer ${token}`)
      .send({ environment: 'datascape' });
    expect(noDataset.status).toBe(400);
    expect(noDataset.body.error).toBe('Choose a dataset first.');

    const badEnvironment = await request(app)
      .post('/api/mappings/generate')
      .set('Authorization', `Bearer ${token}`)
      .send({ datasetId: 'abc', environment: 'jungle' });
    expect(badEnvironment.status).toBe(400);
    expect(badEnvironment.body.error).toBe('Choose one of the listed environments.');
    expect(badEnvironment.body.error).not.toMatch(TECHNICAL);
  });
});

describe('upload limit label', () => {
  it('writes whole and fractional megabytes', () => {
    expect(uploadLimitLabel(10 * 1024 * 1024)).toBe('10 MB');
    expect(uploadLimitLabel(1.5 * 1024 * 1024)).toBe('1.5 MB');
  });
});

describe('plain messages for malformed requests', () => {
  it('explains bad quiz answers without developer terms', async () => {
    const token = await makeUser('quiz-errors@test.io');
    const res = await request(app)
      .put('/api/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ answers: 'abc' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Your quiz answers could not be saved. Answer the questions again.');
  });

  it('explains a bad live setting without developer terms', async () => {
    const token = await makeUser('live-errors@test.io');
    const res = await request(app)
      .post('/api/datasets')
      .set('Authorization', `Bearer ${token}`)
      .send({ content: 'a,b\n1,2\n', sourceType: 'csv', live: 'maybe' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Choose whether live data is on or off.');
  });

  it('answers unknown API addresses with a short sentence', async () => {
    const res = await request(app).get('/api/nothing-here');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Not found.' });
  });
});

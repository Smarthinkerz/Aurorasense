import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { users } from '../db.js';
import { decodeUpload } from '../services/encoding.js';

/** Encodes Latin text as Windows-1252 bytes (every char used here is below 0x100). */
function cp1252(text: string): Buffer {
  return Buffer.from(text, 'latin1');
}

function utf16(text: string, endian: 'le' | 'be'): Buffer {
  const le = Buffer.from(text, 'utf16le');
  if (endian === 'le') return Buffer.concat([Buffer.from([0xff, 0xfe]), le]);
  const be = Buffer.from(le);
  be.swap16();
  return Buffer.concat([Buffer.from([0xfe, 0xff]), be]);
}

describe('decodeUpload', () => {
  it('reads UTF-8 and strips its byte order mark', () => {
    expect(decodeUpload(Buffer.from('﻿city\nZürich', 'utf-8'))).toBe('city\nZürich');
    expect(decodeUpload(Buffer.from('São Paulo,Kraków', 'utf-8'))).toBe('São Paulo,Kraków');
  });

  it('falls back to Windows-1252 when the bytes are not valid UTF-8', () => {
    expect(decodeUpload(cp1252('city;temp\r\nZürich;8,5\r\nMálaga;19'))).toBe(
      'city;temp\r\nZürich;8,5\r\nMálaga;19',
    );
    // 0x80 is the euro sign in Windows-1252, not a Latin-1 control character.
    expect(decodeUpload(Buffer.from([0x80, 0x35]))).toBe('€5');
  });

  it('reads UTF-16 with a byte order mark in both byte orders', () => {
    expect(decodeUpload(utf16('a\tb\r\nZürich\t1', 'le'))).toBe('a\tb\r\nZürich\t1');
    expect(decodeUpload(utf16('a\tb\r\nZürich\t1', 'be'))).toBe('a\tb\r\nZürich\t1');
  });

  it('returns null for binary bytes without a UTF-16 byte order mark', () => {
    expect(decodeUpload(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]))).toBeNull();
    expect(decodeUpload(Buffer.from('a,b', 'utf16le'))).toBeNull();
  });

  it('handles empty and one byte inputs', () => {
    expect(decodeUpload(Buffer.alloc(0))).toBe('');
    expect(decodeUpload(Buffer.from([0x41]))).toBe('A');
  });
});

const app = createApp();
let counter = 0;
async function proUser() {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ email: `encoding-${++counter}@test.io`, password: 'password123' });
  expect(res.status).toBe(201);
  users.setSubscription(res.body.user.id, { tier: 'pro' });
  return res.body.token as string;
}

async function uploadAndRead(token: string, bytes: Buffer, filename: string, sourceType?: string) {
  let req = request(app).post('/api/datasets').set('Authorization', `Bearer ${token}`);
  if (sourceType) req = req.field('sourceType', sourceType);
  const created = await req.attach('file', bytes, filename);
  expect(created.status, filename).toBe(201);
  const read = await request(app)
    .get(`/api/datasets/${created.body.dataset.id}`)
    .set('Authorization', `Bearer ${token}`);
  expect(read.status).toBe(200);
  return read.body.dataset as { columns: { name: string; kind: string }[]; rows: Record<string, unknown>[] };
}

describe('uploads in non UTF-8 encodings', () => {
  it('keeps accented names from a Windows-1252 Excel CSV', async () => {
    const token = await proUser();
    const ds = await uploadAndRead(
      token,
      cp1252('Stadt;Temperatur\r\nZürich;8,5\r\nMálaga;19,25\r\nGenève;10\r\n'),
      'excel-windows.csv',
    );
    expect(ds.columns.map((c) => c.name)).toEqual(['Stadt', 'Temperatur']);
    expect(ds.rows.map((r) => r.Stadt)).toEqual(['Zürich', 'Málaga', 'Genève']);
    expect(ds.rows.map((r) => r.Temperatur)).toEqual([8.5, 19.25, 10]);
  });

  it('accepts an Excel "Unicode Text" export (UTF-16, tab separated, read as CSV) instead of calling it binary', async () => {
    const token = await proUser();
    const ds = await uploadAndRead(
      token,
      utf16('city\tvisitors\r\nZürich\t120\r\nMuscat\t340\r\n', 'le'),
      'unicode-text.txt',
      'csv',
    );
    expect(ds.rows.map((r) => r.city)).toEqual(['Zürich', 'Muscat']);
    expect(ds.rows.map((r) => r.visitors)).toEqual([120, 340]);
  });

  it('still rejects binary files', async () => {
    const token = await proUser();
    const res = await request(app)
      .post('/api/datasets')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00, 0x08, 0x00]), 'renamed.csv');
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('BINARY');
  });
});

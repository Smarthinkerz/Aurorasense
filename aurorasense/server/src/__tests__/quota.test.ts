import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { TIERS, uploadLimitMessage } from '../services/tiers.js';

const app = createApp();
const CSV = 'a,b\n1,2\n3,4';

async function makeUser(email: string) {
  const res = await request(app).post('/api/auth/register').send({ email, password: 'password123' });
  return res.body.token as string;
}

function upload(token: string, extra: Record<string, unknown> = {}) {
  return request(app)
    .post('/api/datasets')
    .set('Authorization', `Bearer ${token}`)
    .send({ name: 'D', sourceType: 'csv', content: CSV, ...extra });
}

describe('free upload quota', () => {
  it('does not give an upload back when a dataset is deleted', async () => {
    const token = await makeUser('quota-delete@test.io');
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      const res = await upload(token);
      expect(res.status).toBe(201);
      ids.push(res.body.dataset.id);
    }
    for (const id of ids) {
      const del = await request(app).delete(`/api/datasets/${id}`).set('Authorization', `Bearer ${token}`);
      expect(del.status).toBeLessThan(300);
    }
    const list = await request(app).get('/api/datasets').set('Authorization', `Bearer ${token}`);
    expect(list.body.uploadsRemaining).toBe(0);
    const again = await upload(token);
    expect(again.status).toBe(402);
    expect(again.body.code).toBe('UPLOAD_LIMIT');
  });

  it('does not let clients write reserved system events', async () => {
    const token = await makeUser('quota-reserved@test.io');
    const res = await request(app)
      .post('/api/analytics/events')
      .set('Authorization', `Bearer ${token}`)
      .send({ type: 'system:dataset_upload' });
    expect(res.status).toBe(400);
  });

  it('treats live "false" from a form as false', async () => {
    const token = await makeUser('quota-live@test.io');
    const res = await request(app)
      .post('/api/datasets')
      .set('Authorization', `Bearer ${token}`)
      .field('live', 'false')
      .attach('file', Buffer.from(CSV), 'data.csv');
    expect(res.status).toBe(201);
    expect(res.body.dataset.live).toBe(false);

    const live = await request(app)
      .post('/api/datasets')
      .set('Authorization', `Bearer ${token}`)
      .field('live', 'true')
      .attach('file', Buffer.from(CSV), 'data.csv');
    expect(live.status).toBe(402);
  });
});

describe('upload limit message', () => {
  it('states the limit from the tier spec', () => {
    expect(uploadLimitMessage('free')).toBe(
      'You have used all 3 free uploads this month. Upgrade to Pro for unlimited uploads.',
    );
    const original = TIERS.free.uploadsPerMonth;
    try {
      TIERS.free.uploadsPerMonth = 1;
      expect(uploadLimitMessage('free')).toBe(
        'You have used your 1 free upload this month. Upgrade to Pro for unlimited uploads.',
      );
    } finally {
      TIERS.free.uploadsPerMonth = original;
    }
  });

  it('is what the API returns when the quota is used up', async () => {
    const original = TIERS.free.uploadsPerMonth;
    try {
      TIERS.free.uploadsPerMonth = 1;
      const token = await makeUser('quota-message@test.io');
      expect((await upload(token)).status).toBe(201);
      const blocked = await upload(token);
      expect(blocked.status).toBe(402);
      expect(blocked.body.error).toBe(uploadLimitMessage('free'));
      expect(blocked.body.error).toContain('1 free upload ');
    } finally {
      TIERS.free.uploadsPerMonth = original;
    }
  });
});

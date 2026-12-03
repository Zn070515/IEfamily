import { test, expect } from 'vitest';
import request from 'supertest';
import { createApp } from './setup';

test('healthz returns ok', async () => {
  const app = await createApp();
  const res = await request(app).get('/healthz');
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ ok: true, db: true });
});

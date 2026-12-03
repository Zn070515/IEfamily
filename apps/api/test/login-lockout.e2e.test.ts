import { test, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from './setup';
import { resetAndSeed } from './helpers';

let app: any;

beforeAll(async () => {
  app = await createApp();
  await resetAndSeed(app);
});

test('failures from one IP cannot lock a member out from another IP', async () => {
  for (let i = 0; i < 10; i += 1) {
    const bad = await request(app)
      .post('/auth/login')
      .set('x-forwarded-for', '9.9.9.9')
      .send({ username: 'a1', password: 'wrong-password' });
    expect(bad.status).toBe(401);
  }

  const attackerStillBlocked = await request(app)
    .post('/auth/login')
    .set('x-forwarded-for', '9.9.9.9')
    .send({ username: 'a1', password: 'pass-a1' });
  expect(attackerStillBlocked.status).toBe(429);

  const legitimate = await request(app)
    .post('/auth/login')
    .set('x-forwarded-for', '8.8.8.8')
    .send({ username: 'a1', password: 'pass-a1' });
  expect(legitimate.status).toBe(201);
});

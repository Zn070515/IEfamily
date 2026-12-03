import { test, expect, beforeAll, vi } from 'vitest';

vi.mock('../src/contexts/membership/auth/wechat.client', () => ({
  exchangeCode: vi.fn(async (code: string) => `openid-${code}`),
}));

import request from 'supertest';
import { createApp } from './setup';
import { resetAndSeed } from './helpers';

let app: any;

beforeAll(async () => {
  app = await createApp();
  await resetAndSeed(app);
});

test('unbound wechat user must bind with name and password', async () => {
  const first = await request(app).post('/auth/wechat').send({ code: 'c1' });
  expect(first.status).toBe(201);
  expect(first.body.bound).toBe(false);

  const wrong = await request(app)
    .post('/auth/wechat')
    .send({ code: 'c1', username: 'a1', password: 'nope' });
  expect(wrong.status).toBe(401);

  const bound = await request(app)
    .post('/auth/wechat')
    .send({ code: 'c1', username: 'a1', password: 'pass-a1' });
  expect(bound.status).toBe(201);
  expect(bound.body.bound).toBe(true);
  expect(bound.body.token).toBeTruthy();

  const me = await request(app)
    .get('/me')
    .set('authorization', `Bearer ${bound.body.token}`);
  expect(me.status).toBe(200);
  expect(me.body.username).toBe('a1');
});

test('bound wechat user signs in without a password', async () => {
  const again = await request(app).post('/auth/wechat').send({ code: 'c1' });
  expect(again.status).toBe(201);
  expect(again.body.bound).toBe(true);
  expect(again.body.token).toBeTruthy();
});

test('concurrent bindings for one account settle once', async () => {
  const [x, y] = await Promise.all([
    request(app)
      .post('/auth/wechat')
      .send({ code: 'cb1', username: 'b1', password: 'pass-b1' }),
    request(app)
      .post('/auth/wechat')
      .send({ code: 'cb2', username: 'b1', password: 'pass-b1' }),
  ]);
  const statuses = [x.status, y.status].sort();
  expect(statuses).toEqual([201, 409]);

  const winner = x.status === 201 ? x : y;
  const me = await request(app)
    .get('/me')
    .set('authorization', `Bearer ${winner.body.token}`);
  expect(me.status).toBe(200);
  expect(me.body.username).toBe('b1');
});

test('wechat binding is throttled', async () => {
  let last = 0;
  for (let i = 0; i < 11; i += 1) {
    const res = await request(app)
      .post('/auth/wechat')
      .send({ code: `throttle-${i}`, username: 'a2', password: 'wrong' });
    last = res.status;
  }
  expect(last).toBe(429);
});

test('an account cannot be bound to a second wechat identity', async () => {
  const conflict = await request(app)
    .post('/auth/wechat')
    .send({ code: 'c2', username: 'a1', password: 'pass-a1' });
  expect(conflict.status).toBe(409);
});

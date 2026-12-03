import { test, expect, beforeAll } from 'vitest';
import request from 'supertest';

process.env.GAME_CREATE_PER_MINUTE = '3';

const { createApp } = await import('./setup');
const { resetAndSeed } = await import('./helpers');

let app: any;

beforeAll(async () => {
  app = await createApp();
  await resetAndSeed(app);
});

async function login(username: string) {
  const r = await request(app)
    .post('/auth/login')
    .send({ username, password: `pass-${username}` });
  return r.body.token;
}

test('a single account cannot create rooms without bound', async () => {
  const a1 = await login('a1');
  for (let i = 0; i < 3; i += 1) {
    const created = await request(app)
      .post('/games')
      .set('authorization', `Bearer ${a1}`)
      .send({});
    expect(created.status).toBe(201);
  }
  const blocked = await request(app)
    .post('/games')
    .set('authorization', `Bearer ${a1}`)
    .send({});
  expect(blocked.status).toBe(429);
});

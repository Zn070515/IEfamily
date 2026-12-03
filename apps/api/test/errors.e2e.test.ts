import { test, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from './setup';
import { resetAndSeed } from './helpers';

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

test('malformed identifiers are a client error, not a 500', async () => {
  const a1 = await login('a1');

  const game = await request(app).get('/games/not-a-uuid').set('authorization', `Bearer ${a1}`);
  expect(game.status).toBe(400);

  const memory = await request(app)
    .get('/memories/not-a-uuid')
    .set('authorization', `Bearer ${a1}`);
  expect(memory.status).toBe(400);
});

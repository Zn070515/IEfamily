import { test, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from './setup';
import { resetAndSeed } from './helpers';

let app: any;

beforeAll(async () => {
  app = await createApp();
  await resetAndSeed(app);
});

test('login succeeds and /me returns identity', async () => {
  const login = await request(app)
    .post('/auth/login')
    .send({ username: 'a1', password: 'pass-a1' });
  expect(login.status).toBe(201);

  const me = await request(app)
    .get('/me')
    .set('authorization', `Bearer ${login.body.token}`);
  expect(me.status).toBe(200);
  expect(me.body.username).toBe('a1');
  expect(me.body.departmentCode).toBe('dept-a');
});

test('wrong password and missing token are rejected', async () => {
  const bad = await request(app)
    .post('/auth/login')
    .send({ username: 'a1', password: 'nope' });
  expect(bad.status).toBe(401);

  const noToken = await request(app).get('/me');
  expect(noToken.status).toBe(401);
});

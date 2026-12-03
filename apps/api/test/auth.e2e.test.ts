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

test('password can be changed and old password stops working', async () => {
  const login = await request(app)
    .post('/auth/login')
    .send({ username: 'a1', password: 'pass-a1' });
  const token = login.body.token;

  const wrong = await request(app)
    .post('/auth/password')
    .set('authorization', `Bearer ${token}`)
    .send({ currentPassword: 'nope', newPassword: 'new-pass-1' });
  expect(wrong.status).toBe(401);

  const ok = await request(app)
    .post('/auth/password')
    .set('authorization', `Bearer ${token}`)
    .send({ currentPassword: 'pass-a1', newPassword: 'new-pass-1' });
  expect(ok.status).toBe(201);
  expect(ok.body.token).toBeTruthy();

  const revoked = await request(app)
    .get('/me')
    .set('authorization', `Bearer ${token}`);
  expect(revoked.status).toBe(401);

  const refreshed = await request(app)
    .get('/me')
    .set('authorization', `Bearer ${ok.body.token}`);
  expect(refreshed.status).toBe(200);

  const oldLogin = await request(app)
    .post('/auth/login')
    .send({ username: 'a1', password: 'pass-a1' });
  expect(oldLogin.status).toBe(401);

  const newLogin = await request(app)
    .post('/auth/login')
    .send({ username: 'a1', password: 'new-pass-1' });
  expect(newLogin.status).toBe(201);
});

test('repeated failures are throttled', async () => {
  let last = 0;
  for (let i = 0; i < 11; i += 1) {
    const res = await request(app)
      .post('/auth/login')
      .send({ username: 'ghost', password: 'nope' });
    last = res.status;
  }
  expect(last).toBe(429);
});

test('wrong password and missing token are rejected', async () => {
  const bad = await request(app)
    .post('/auth/login')
    .send({ username: 'a1', password: 'nope' });
  expect(bad.status).toBe(401);

  const noToken = await request(app).get('/me');
  expect(noToken.status).toBe(401);
});

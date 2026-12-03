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

test('departments are public and contain seeded units', async () => {
  const res = await request(app).get('/departments');
  expect(res.status).toBe(200);
  const codes = res.body.map((x: any) => x.code);
  expect(codes).toContain('dept-a');
  expect(codes).toContain('presidium');
});

test('/me exposes membership status', async () => {
  const active = await login('a1');
  const activeMe = await request(app).get('/me').set('authorization', `Bearer ${active}`);
  expect(activeMe.body.membership.status).toBe('active');
  expect(activeMe.body.membership.departmentCode).toBe('dept-a');

  const pending = await login('a2');
  const pendingMe = await request(app).get('/me').set('authorization', `Bearer ${pending}`);
  expect(pendingMe.body.membership.status).toBe('pending');
});

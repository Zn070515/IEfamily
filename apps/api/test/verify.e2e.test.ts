import { test, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from './setup';
import { resetAndSeed } from './helpers';
import { pool } from '../src/platform/db';

let app: any;

beforeAll(async () => {
  app = await createApp();
  await resetAndSeed(app);
});

async function login(username: string, password?: string) {
  const r = await request(app)
    .post('/auth/login')
    .send({ username, password: password || `pass-${username}` });
  return r.body.token;
}

test('pending account cannot verify anyone; same-dept member can', async () => {
  const a2 = await login('a2');
  const listAsPending = await request(app)
    .get('/departments/dept-a/pending')
    .set('authorization', `Bearer ${a2}`);
  expect(listAsPending.status).toBe(403);

  const a1 = await login('a1');
  const list = await request(app)
    .get('/departments/dept-a/pending')
    .set('authorization', `Bearer ${a1}`);
  expect(list.status).toBe(200);
  expect(list.body.map((x: any) => x.username)).toContain('a2');
});

test('cross-department verification is rejected', async () => {
  const b1 = await login('b1');
  const target = await pool.query("SELECT id FROM accounts WHERE username = 'a2'");
  const res = await request(app)
    .post(`/accounts/${target.rows[0].id}/verify`)
    .set('authorization', `Bearer ${b1}`);
  expect(res.status).toBe(403);
});

test('concurrent verification activates exactly once', async () => {
  const a1 = await login('a1');
  const target = await pool.query("SELECT id FROM accounts WHERE username = 'a2'");

  const [x, y] = await Promise.all([
    request(app)
      .post(`/accounts/${target.rows[0].id}/verify`)
      .set('authorization', `Bearer ${a1}`),
    request(app)
      .post(`/accounts/${target.rows[0].id}/verify`)
      .set('authorization', `Bearer ${a1}`),
  ]);
  const statuses = [x.status, y.status].sort();
  expect(statuses).toEqual([201, 409]);

  const count = await pool.query(
    "SELECT count(*)::int AS n FROM memberships WHERE account_id = $1 AND status = 'active'",
    [target.rows[0].id],
  );
  expect(count.rows[0].n).toBe(1);
});

test('invalid registration payload returns 400 with details', async () => {
  const res = await request(app).post('/registrations').send({
    username: 'x',
    displayName: '',
    departmentCode: 'dept-a',
    password: '123',
  });
  expect(res.status).toBe(400);
  expect(Array.isArray(res.body.message)).toBe(true);
});

test('self registration creates a pending membership with no access', async () => {
  const reg = await request(app).post('/registrations').send({
    username: 'a3',
    displayName: 'A3 新人',
    departmentCode: 'dept-a',
    password: 'pass-a3-123',
  });
  expect(reg.status).toBe(201);

  const token = await login('a3', 'pass-a3-123');
  const res = await request(app)
    .get('/work/dept-a')
    .set('authorization', `Bearer ${token}`);
  expect(res.status).toBe(403);
});

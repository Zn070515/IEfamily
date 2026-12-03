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

test('admin lists members with membership status; non-admin rejected', async () => {
  const admin = await login('admin', 'admin-dev-password');
  const list = await request(app).get('/admin/members').set('authorization', `Bearer ${admin}`);
  expect(list.status).toBe(200);
  const a1 = list.body.find((x: any) => x.username === 'a1');
  expect(a1.status).toBe('active');
  expect(a1.departmentName).toBe('文艺部');

  const a1Token = await login('a1');
  const denied = await request(app)
    .get('/admin/members')
    .set('authorization', `Bearer ${a1Token}`);
  expect(denied.status).toBe(403);
});

test('non-admin cannot set end date', async () => {
  const a1 = await login('a1');
  const target = await pool.query("SELECT id FROM accounts WHERE username = 'a1'");
  const res = await request(app)
    .post(`/admin/members/${target.rows[0].id}/end-date`)
    .set('authorization', `Bearer ${a1}`)
    .send({ endsAt: new Date().toISOString() });
  expect(res.status).toBe(403);
});

test('end date revokes write and keeps read', async () => {
  const a1 = await login('a1');
  const admin = await login('admin', 'admin-dev-password');

  const target = await pool.query("SELECT id FROM accounts WHERE username = 'a1'");
  const set = await request(app)
    .post(`/admin/members/${target.rows[0].id}/end-date`)
    .set('authorization', `Bearer ${admin}`)
    .send({ endsAt: new Date(Date.now() - 1000).toISOString() });
  expect(set.status).toBe(201);

  const write = await request(app)
    .post('/work/dept-a')
    .set('authorization', `Bearer ${a1}`)
    .send({ title: 'x', visibility: 'normal' });
  expect(write.status).toBe(403);

  const read = await request(app).get('/work/dept-a').set('authorization', `Bearer ${a1}`);
  expect(read.status).toBe(200);
  expect(read.body.readOnly).toBe(true);

  const me = await request(app).get('/me').set('authorization', `Bearer ${a1}`);
  expect(me.body.membership.status).toBe('ended');

  const b1 = await login('b1');
  const search = await request(app)
    .get('/members?q=A1')
    .set('authorization', `Bearer ${b1}`);
  const found = search.body.find((m: any) => m.displayName === 'A1');
  expect(found).toBeTruthy();
  expect(found.current).toBe(false);
});

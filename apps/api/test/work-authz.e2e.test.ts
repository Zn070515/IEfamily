import { test, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from './setup';
import { resetAndSeed } from './helpers';
import { pool } from '../src/platform/db';
import { hashPassword } from '../src/contexts/membership/auth/password';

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

test('own department can write normal and internal; other department reads normal only', async () => {
  const a1 = await login('a1');
  const b1 = await login('b1');

  const normal = await request(app)
    .post('/work/dept-a')
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '本部门公告', visibility: 'normal' });
  expect(normal.status).toBe(201);

  const internal = await request(app)
    .post('/work/dept-a')
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '内部资料', visibility: 'internal' });
  expect(internal.status).toBe(201);

  const own = await request(app).get('/work/dept-a').set('authorization', `Bearer ${a1}`);
  expect(own.status).toBe(200);
  expect(own.body.readOnly).toBe(false);
  expect(own.body.items).toHaveLength(2);

  const cross = await request(app).get('/work/dept-a').set('authorization', `Bearer ${b1}`);
  expect(cross.status).toBe(200);
  expect(cross.body.readOnly).toBe(true);
  expect(cross.body.items.map((x: any) => x.title)).toEqual(['本部门公告']);

  const crossWrite = await request(app)
    .post('/work/dept-a')
    .set('authorization', `Bearer ${b1}`)
    .send({ title: '越权', visibility: 'normal' });
  expect(crossWrite.status).toBe(403);
});

test('alumni and observer see normal work read-only', async () => {
  const a1 = await login('a1');
  await request(app)
    .post('/work/dept-a')
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '公开内容', visibility: 'normal' });

  const alumniToken = await makeEndedMember('alumni1', 'dept-a');
  const observerToken = await makeObserver('observer1');

  for (const token of [alumniToken, observerToken]) {
    const list = await request(app).get('/work/dept-a').set('authorization', `Bearer ${token}`);
    expect(list.status).toBe(200);
    expect(list.body.readOnly).toBe(true);
    expect(list.body.items.every((x: any) => x.visibility === 'normal')).toBe(true);

    const write = await request(app)
      .post('/work/dept-b')
      .set('authorization', `Bearer ${token}`)
      .send({ title: 'x', visibility: 'normal' });
    expect(write.status).toBe(403);
  }
});

async function makeEndedMember(username: string, dept: string) {
  const r = await pool.query(
    `INSERT INTO accounts (display_name, username, password_hash, kind, department_code)
     VALUES ($1, $2, $3, 'member', $4) RETURNING id`,
    [username, username, hashPassword(`pass-${username}`), dept],
  );
  await pool.query(
    `INSERT INTO memberships (account_id, department_code, status, starts_at, ended_at)
     VALUES ($1, $2, 'ended', now() - interval '1 year', now())`,
    [r.rows[0].id, dept],
  );
  return login(username);
}

async function makeObserver(username: string) {
  await pool.query(
    `INSERT INTO accounts (display_name, username, password_hash, kind, department_code)
     VALUES ($1, $2, $3, 'observer', NULL)`,
    [username, username, hashPassword(`pass-${username}`)],
  );
  return login(username);
}

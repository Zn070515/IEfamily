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

test('default layout is returned with editability by department', async () => {
  const a1 = await login('a1');
  const b1 = await login('b1');

  const own = await request(app)
    .get('/departments/dept-a/layout')
    .set('authorization', `Bearer ${a1}`);
  expect(own.status).toBe(200);
  expect(own.body.source).toBe('default');
  expect(own.body.editable).toBe(true);
  expect(own.body.version).toBe(0);
  expect(own.body.modules.map((m: any) => m.code)).toEqual(['work', 'members']);

  const cross = await request(app)
    .get('/departments/dept-a/layout')
    .set('authorization', `Bearer ${b1}`);
  expect(cross.status).toBe(200);
  expect(cross.body.editable).toBe(false);
});

test('cross-department layout write is rejected', async () => {
  const b1 = await login('b1');
  const res = await request(app)
    .put('/departments/dept-a/layout')
    .set('authorization', `Bearer ${b1}`)
    .send({ version: 0, modules: [{ code: 'work' }] });
  expect(res.status).toBe(403);
});

test('layout saves, persists for another member, and rejects stale versions', async () => {
  const a1 = await login('a1');
  const a9 = await makeActiveMember('a9', 'dept-a');

  const saved = await request(app)
    .put('/departments/dept-a/layout')
    .set('authorization', `Bearer ${a1}`)
    .send({
      version: 0,
      modules: [{ code: 'members' }, { code: 'work' }, { code: 'projects' }],
    });
  expect(saved.status).toBe(200);
  expect(saved.body.source).toBe('saved');
  expect(saved.body.version).toBe(1);
  expect(saved.body.modules.map((m: any) => m.code)).toEqual([
    'members',
    'work',
    'projects',
  ]);
  expect(saved.body.modules.find((m: any) => m.code === 'projects').implemented).toBe(false);

  const seen = await request(app)
    .get('/departments/dept-a/layout')
    .set('authorization', `Bearer ${a9}`);
  expect(seen.body.modules.map((m: any) => m.code)).toEqual([
    'members',
    'work',
    'projects',
  ]);
  expect(seen.body.editable).toBe(true);

  const stale = await request(app)
    .put('/departments/dept-a/layout')
    .set('authorization', `Bearer ${a1}`)
    .send({ version: 0, modules: [{ code: 'work' }] });
  expect(stale.status).toBe(409);

  const unknown = await request(app)
    .put('/departments/dept-a/layout')
    .set('authorization', `Bearer ${a1}`)
    .send({ version: 1, modules: [{ code: 'nope' }] });
  expect(unknown.status).toBe(409);
});

async function makeActiveMember(username: string, dept: string) {
  const r = await pool.query(
    `INSERT INTO accounts (display_name, username, password_hash, kind, department_code)
     VALUES ($1, $2, $3, 'member', $4) RETURNING id`,
    [username, username, hashPassword(`pass-${username}`), dept],
  );
  await pool.query(
    `INSERT INTO memberships (account_id, department_code, status, starts_at)
     VALUES ($1, $2, 'active', now())`,
    [r.rows[0].id, dept],
  );
  return login(username);
}

test('department member list hides usernames across departments', async () => {
  const a1 = await login('a1');
  const b1 = await login('b1');

  const own = await request(app)
    .get('/departments/dept-a/members')
    .set('authorization', `Bearer ${a1}`);
  expect(own.status).toBe(200);
  expect(own.body.map((x: any) => x.username)).toContain('a1');

  const cross = await request(app)
    .get('/departments/dept-a/members')
    .set('authorization', `Bearer ${b1}`);
  expect(cross.status).toBe(200);
  expect(cross.body.every((x: any) => x.username === undefined)).toBe(true);
});

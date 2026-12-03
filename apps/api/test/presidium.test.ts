import { test, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from './setup';
import { resetAndSeed } from './helpers';
import { pool } from '../src/platform/db';
import { hashPassword } from '../src/contexts/membership/auth/password';

let app: any;
let p1 = '';

beforeAll(async () => {
  app = await createApp();
  await resetAndSeed(app);

  const acc = await pool.query(
    `INSERT INTO accounts (display_name, username, password_hash, kind, department_code)
     VALUES ('主席团成员', 'p1', $1, 'member', 'presidium') RETURNING id`,
    [hashPassword('pass-p1')],
  );
  await pool.query(
    `INSERT INTO memberships (account_id, department_code, status, starts_at)
     VALUES ($1, 'presidium', 'active', now())`,
    [acc.rows[0].id],
  );

  const login = await request(app)
    .post('/auth/login')
    .send({ username: 'p1', password: 'pass-p1' });
  p1 = login.body.token;
});

async function login(username: string) {
  const r = await request(app)
    .post('/auth/login')
    .send({ username, password: `pass-${username}` });
  return r.body.token;
}

test('presidium members read and write every department work record', async () => {
  const a1 = await login('a1');
  const b1 = await login('b1');
  const created = await request(app)
    .post('/work/dept-a')
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '文艺部内部资料', visibility: 'internal' });
  expect(created.status).toBe(201);

  const presidiumView = await request(app)
    .get('/work/dept-a')
    .set('authorization', `Bearer ${p1}`);
  expect(presidiumView.status).toBe(200);
  expect(presidiumView.body.readOnly).toBe(false);
  expect(presidiumView.body.items.some((x: any) => x.title === '文艺部内部资料')).toBe(true);

  const presidiumWrite = await request(app)
    .post('/work/dept-a')
    .set('authorization', `Bearer ${p1}`)
    .send({ title: '主席团补充', visibility: 'internal' });
  expect(presidiumWrite.status).toBe(201);

  const otherDeptView = await request(app)
    .get('/work/dept-a')
    .set('authorization', `Bearer ${b1}`);
  expect(otherDeptView.body.readOnly).toBe(true);
  expect(otherDeptView.body.items.some((x: any) => x.title === '文艺部内部资料')).toBe(false);

  const otherDeptWrite = await request(app)
    .post('/work/dept-a')
    .set('authorization', `Bearer ${b1}`)
    .send({ title: '越权', visibility: 'normal' });
  expect(otherDeptWrite.status).toBe(403);
});

test('presidium members edit layouts and verify any department', async () => {
  const b1 = await login('b1');
  const layout = await request(app)
    .get('/departments/dept-a/layout')
    .set('authorization', `Bearer ${p1}`);
  expect(layout.body.editable).toBe(true);

  const saved = await request(app)
    .put('/departments/dept-a/layout')
    .set('authorization', `Bearer ${p1}`)
    .send({ version: layout.body.version, modules: [{ code: 'work' }, { code: 'members' }] });
  expect(saved.status).toBe(200);

  const deniedLayout = await request(app)
    .put('/departments/dept-a/layout')
    .set('authorization', `Bearer ${b1}`)
    .send({ version: saved.body.version, modules: [{ code: 'work' }] });
  expect(deniedLayout.status).toBe(403);

  const pending = await request(app)
    .get('/departments/dept-a/pending')
    .set('authorization', `Bearer ${p1}`);
  expect(pending.status).toBe(200);
  expect(pending.body.some((x: any) => x.username === 'a2')).toBe(true);

  const a2Id = (await pool.query("SELECT id FROM accounts WHERE username = 'a2'")).rows[0].id;
  const verified = await request(app)
    .post(`/accounts/${a2Id}/verify`)
    .set('authorization', `Bearer ${p1}`)
    .send({});
  expect(verified.status).toBe(201);

  const members = await request(app)
    .get('/departments/dept-a/members')
    .set('authorization', `Bearer ${p1}`);
  expect(members.status).toBe(200);
  expect(members.body.find((x: any) => x.displayName === 'A1').username).toBe('a1');
});

test('the presidium unit cannot be joined by public registration or verification', async () => {
  const registered = await request(app)
    .post('/registrations')
    .send({
      username: 'unitreg',
      displayName: '冒充主席团',
      departmentCode: 'presidium',
      password: 'password-123',
    });
  expect(registered.status).toBe(403);

  const acc = await pool.query(
    `INSERT INTO accounts (display_name, username, password_hash, kind, department_code)
     VALUES ('待核验主席团', 'unitpending', $1, 'member', 'presidium') RETURNING id`,
    [hashPassword('pass-unitpending')],
  );
  await pool.query(
    `INSERT INTO memberships (account_id, department_code, status)
     VALUES ($1, 'presidium', 'pending')`,
    [acc.rows[0].id],
  );
  const verified = await request(app)
    .post(`/accounts/${acc.rows[0].id}/verify`)
    .set('authorization', `Bearer ${p1}`)
    .send({});
  expect(verified.status).toBe(403);
});

test('leaving the presidium revokes cross-department rights', async () => {
  await pool.query(
    `UPDATE memberships SET status = 'ended', ended_at = now()
      WHERE account_id = (SELECT id FROM accounts WHERE username = 'p1')`,
  );

  const work = await request(app).get('/work/dept-a').set('authorization', `Bearer ${p1}`);
  expect(work.status).toBe(200);
  expect(work.body.readOnly).toBe(true);

  const write = await request(app)
    .post('/work/dept-a')
    .set('authorization', `Bearer ${p1}`)
    .send({ title: '离任后写入', visibility: 'normal' });
  expect(write.status).toBe(403);

  const layout = await request(app)
    .put('/departments/dept-a/layout')
    .set('authorization', `Bearer ${p1}`)
    .send({ version: 1, modules: [{ code: 'work' }] });
  expect(layout.status).toBe(403);

  const pending = await request(app)
    .get('/departments/dept-a/pending')
    .set('authorization', `Bearer ${p1}`);
  expect(pending.status).toBe(403);
});

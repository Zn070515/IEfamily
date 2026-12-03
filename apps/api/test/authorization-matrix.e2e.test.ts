import { test, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from './setup';
import { resetAndSeed } from './helpers';
import { pool } from '../src/platform/db';
import { hashPassword } from '../src/contexts/membership/auth/password';

let app: any;
const tokens: Record<string, string> = {};
let b1Id = '';

async function makeMember(username: string, dept: string, status: 'active' | 'ended') {
  const r = await pool.query(
    `INSERT INTO accounts (display_name, username, password_hash, kind, department_code)
     VALUES ($1, $1, $2, 'member', $3) RETURNING id`,
    [username, hashPassword(`pass-${username}`), dept],
  );
  await pool.query(
    `INSERT INTO memberships (account_id, department_code, status, starts_at, ended_at)
     VALUES ($1, $2, $3, now() - interval '1 year',
             CASE WHEN $3 = 'ended' THEN now() ELSE NULL END)`,
    [r.rows[0].id, dept, status],
  );
}

async function makeObserver(username: string) {
  await pool.query(
    `INSERT INTO accounts (display_name, username, password_hash, kind, department_code)
     VALUES ($1, $1, $2, 'observer', NULL)`,
    [username, hashPassword(`pass-${username}`)],
  );
}

async function login(username: string) {
  const r = await request(app)
    .post('/auth/login')
    .send({ username, password: `pass-${username}` });
  return r.body.token;
}

beforeAll(async () => {
  app = await createApp();
  await resetAndSeed(app);
  await makeMember('alumni', 'dept-a', 'ended');
  await makeObserver('observer');

  for (const name of ['a1', 'b1', 'a2', 'alumni', 'observer']) {
    tokens[name] = await login(name);
  }
  const b = await pool.query("SELECT id FROM accounts WHERE username = 'b1'");
  b1Id = b.rows[0].id;
});

type Case = {
  name: string;
  who: string;
  method: 'GET' | 'POST';
  path: string;
  body?: object | (() => object);
  status: number;
};

const cases: Case[] = [
  { name: '未核验读部门工作被拒', who: 'a2', method: 'GET', path: '/work/dept-a', status: 403 },
  { name: '未核验写部门工作被拒', who: 'a2', method: 'POST', path: '/work/dept-a', body: { title: 'x' }, status: 403 },
  { name: '未核验列项目被拒', who: 'a2', method: 'GET', path: '/projects', status: 403 },
  { name: '未核验搜成员被拒', who: 'a2', method: 'GET', path: '/members', status: 403 },
  { name: '未核验发邀请被拒', who: 'a2', method: 'POST', path: '/connections', body: () => ({ toId: b1Id, topic: 'x' }), status: 403 },
  { name: '本部门现任读工作', who: 'a1', method: 'GET', path: '/work/dept-a', status: 200 },
  { name: '本部门现任写工作', who: 'a1', method: 'POST', path: '/work/dept-a', body: { title: 'matrix' }, status: 201 },
  { name: '跨部门写工作被拒', who: 'b1', method: 'POST', path: '/work/dept-a', body: { title: 'x' }, status: 403 },
  { name: '跨部门读工作只读', who: 'b1', method: 'GET', path: '/work/dept-a', status: 200 },
  { name: '往届写工作被拒', who: 'alumni', method: 'POST', path: '/work/dept-a', body: { title: 'x' }, status: 403 },
  { name: '往届读工作允许', who: 'alumni', method: 'GET', path: '/work/dept-a', status: 200 },
  { name: '往届列项目允许', who: 'alumni', method: 'GET', path: '/projects', status: 200 },
  { name: '往届建项目被拒', who: 'alumni', method: 'POST', path: '/projects', body: { title: 'x', mode: 'public' }, status: 403 },
  { name: '往届可参与文化连接', who: 'alumni', method: 'POST', path: '/connections', body: () => ({ toId: b1Id, topic: 'culture' }), status: 201 },
  { name: '观察者可读工作', who: 'observer', method: 'GET', path: '/work/dept-a', status: 200 },
  { name: '观察者不能搜成员', who: 'observer', method: 'GET', path: '/members', status: 403 },
  { name: '观察者不能看部门成员名录', who: 'observer', method: 'GET', path: '/departments/dept-a/members', status: 403 },
];

for (const c of cases) {
  test(c.name, async () => {
    const req = request(app)
      [c.method === 'GET' ? 'get' : 'post'](c.path)
      .set('authorization', `Bearer ${tokens[c.who]}`);
    const body = typeof c.body === 'function' ? c.body() : c.body;
    const res = body ? await req.send(body) : await req;
    if (res.status !== c.status) console.log('CASE', c.name, res.status, res.body);
    expect(res.status).toBe(c.status);
  });
}

test('跨部门读工作返回只读标记', async () => {
  const res = await request(app)
    .get('/work/dept-a')
    .set('authorization', `Bearer ${tokens.b1}`);
  expect(res.body.readOnly).toBe(true);
});

test('往届读工作返回只读标记', async () => {
  const res = await request(app)
    .get('/work/dept-a')
    .set('authorization', `Bearer ${tokens.alumni}`);
  expect(res.body.readOnly).toBe(true);
});

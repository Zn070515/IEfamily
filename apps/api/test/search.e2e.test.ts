import { test, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from './setup';
import { resetAndSeed } from './helpers';
import { pool } from '../src/platform/db';
import { hashPassword } from '../src/contexts/membership/auth/password';

let app: any;
let internalId = '';
let publicId = '';
let a1 = '';
let b1 = '';
const term = '搜索';

beforeAll(async () => {
  app = await createApp();
  await resetAndSeed(app);

  const a = await request(app)
    .post('/auth/login')
    .send({ username: 'a1', password: 'pass-a1' });
  a1 = a.body.token;
  const b = await request(app)
    .post('/auth/login')
    .send({ username: 'b1', password: 'pass-b1' });
  b1 = b.body.token;
  const b1Id = (await pool.query("SELECT id FROM accounts WHERE username = 'b1'")).rows[0].id;

  const internal = await request(app)
    .post('/projects')
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '搜索内部项目', description: '', mode: 'internal' });
  internalId = internal.body.id;

  const pub = await request(app)
    .post('/projects')
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '搜索公开项目', description: '', mode: 'public' });
  publicId = pub.body.id;

  await request(app)
    .post(`/projects/${internalId}/assets`)
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '搜索的资料', kind: 'text', content: '关键字在正文里', note: '' });

  await request(app)
    .post('/anchors')
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '搜索锚点', description: '跨业务索引' });

  const conn = await request(app)
    .post('/connections')
    .set('authorization', `Bearer ${a1}`)
    .send({ toId: b1Id, topic: '搜索共同记忆', message: '' });
  await request(app)
    .post(`/connections/${conn.body.id}/accept`)
    .set('authorization', `Bearer ${b1}`)
    .send({});
  await request(app)
    .post(`/connections/${conn.body.id}/complete`)
    .set('authorization', `Bearer ${b1}`)
    .send({ note: '完成' });
  await request(app)
    .post(`/connections/${conn.body.id}/memory`)
    .set('authorization', `Bearer ${a1}`)
    .send({ summary: '一次值得记住的交流' });

  await pool.query(
    `INSERT INTO accounts (display_name, username, password_hash, kind, department_code)
     VALUES ('搜索老师', 'observer-search', $1, 'observer', NULL)`,
    [hashPassword('pass-observer-search')],
  );
});

async function search(token: string, q: string) {
  return request(app).get(`/search?q=${encodeURIComponent(q)}`).set('authorization', `Bearer ${token}`);
}

test('a member searches across projects, assets, memories and anchors', async () => {
  const r = await search(a1, term);
  expect(r.status).toBe(200);
  const types = new Set(r.body.map((x: any) => x.type));
  expect(types.has('project')).toBe(true);
  expect(types.has('asset')).toBe(true);
  expect(types.has('memory')).toBe(true);
  expect(types.has('anchor')).toBe(true);
  expect(r.body.some((x: any) => x.id === internalId)).toBe(true);
  expect(r.body.some((x: any) => x.id === publicId)).toBe(true);
});

test('search follows project authorization per member', async () => {
  const r = await search(b1, term);
  expect(r.status).toBe(200);
  expect(r.body.some((x: any) => x.id === internalId)).toBe(false);
  expect(r.body.some((x: any) => x.id === publicId)).toBe(true);
  expect(r.body.some((x: any) => x.type === 'asset')).toBe(false);
  // The memory belongs to both connection participants.
  expect(r.body.some((x: any) => x.type === 'memory')).toBe(true);
});

test('observers see public work but not members or internal projects', async () => {
  const login = await request(app)
    .post('/auth/login')
    .send({ username: 'observer-search', password: 'pass-observer-search' });
  const r = await search(login.body.token, term);
  expect(r.status).toBe(200);
  expect(r.body.some((x: any) => x.id === internalId)).toBe(false);
  expect(r.body.some((x: any) => x.id === publicId)).toBe(true);
  expect(r.body.some((x: any) => x.type === 'member')).toBe(false);
});

test('pending members cannot search and empty queries return nothing', async () => {
  const pending = await request(app)
    .post('/auth/login')
    .send({ username: 'a2', password: 'pass-a2' });
  const denied = await search(pending.body.token, term);
  expect(denied.status).toBe(403);

  const empty = await search(a1, '   ');
  expect(empty.status).toBe(200);
  expect(empty.body).toEqual([]);

  // LIKE wildcards are matched literally, not as "everything".
  const wildcard = await search(a1, '%');
  expect(wildcard.status).toBe(200);
  expect(wildcard.body).toEqual([]);
});

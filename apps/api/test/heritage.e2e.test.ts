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

async function login(username: string) {
  const r = await request(app)
    .post('/auth/login')
    .send({ username, password: `pass-${username}` });
  return r.body.token;
}

async function createProject(token: string, mode: 'public' | 'internal') {
  const r = await request(app)
    .post('/projects')
    .set('authorization', `Bearer ${token}`)
    .send({ title: `heritage-${mode}`, description: '', mode });
  return r.body.id;
}

test('assets have versions and fixed handover references do not drift', async () => {
  const a1 = await login('a1');
  const b1 = await login('b1');
  const projectId = await createProject(a1, 'public');

  const created = await request(app)
    .post(`/projects/${projectId}/assets`)
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '十佳策划', kind: 'text', content: 'V1 初稿', note: '初版' });
  expect(created.status).toBe(201);
  const assetId = created.body.id;
  expect(created.body.versions[0].version).toBe(1);

  const v2 = await request(app)
    .post(`/assets/${assetId}/versions`)
    .set('authorization', `Bearer ${a1}`)
    .send({ kind: 'text', content: 'V2 修订稿', note: '补充流程' });
  expect(v2.status).toBe(201);
  expect(v2.body.versions.map((x: any) => x.version)).toEqual([2, 1]);

  const list = await request(app)
    .get(`/projects/${projectId}/assets`)
    .set('authorization', `Bearer ${b1}`);
  expect(list.status).toBe(200);
  expect(list.body[0].versions).toHaveLength(2);

  const writeDenied = await request(app)
    .post(`/projects/${projectId}/assets`)
    .set('authorization', `Bearer ${b1}`)
    .send({ title: 'x', kind: 'text', content: 'x' });
  expect(writeDenied.status).toBe(403);

  const handover = await request(app)
    .post(`/projects/${projectId}/handovers`)
    .set('authorization', `Bearer ${a1}`)
    .send({ summary: '交接给下一届', refs: [{ assetId, version: 1 }] });
  expect(handover.status).toBe(201);
  expect(handover.body.refs[0].content).toBe('V1 初稿');

  await request(app)
    .post(`/assets/${assetId}/versions`)
    .set('authorization', `Bearer ${a1}`)
    .send({ kind: 'text', content: 'V3 定稿', note: '最终版' });

  const afterUpdate = await request(app)
    .get(`/handovers/${handover.body.id}`)
    .set('authorization', `Bearer ${a1}`);
  expect(afterUpdate.body.refs[0].version).toBe(1);
  expect(afterUpdate.body.refs[0].content).toBe('V1 初稿');

  const visible = await request(app).get('/handovers').set('authorization', `Bearer ${b1}`);
  expect(visible.status).toBe(200);
  expect(visible.body.some((h: any) => h.id === handover.body.id)).toBe(true);

  await pool.query('UPDATE projects SET title = $2 WHERE id = $1', [projectId, '改名后的项目']);
  const snapshot = await request(app)
    .get(`/handovers/${handover.body.id}`)
    .set('authorization', `Bearer ${a1}`);
  expect(snapshot.body.projectTitle).toBe('heritage-public');
});

test('handover can be created after the project is completed', async () => {
  const a1 = await login('a1');
  const projectId = await createProject(a1, 'public');

  const asset = await request(app)
    .post(`/projects/${projectId}/assets`)
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '赛后总结', kind: 'text', content: 'V1', note: '' });
  expect(asset.status).toBe(201);

  const complete = await request(app)
    .post(`/projects/${projectId}/complete`)
    .set('authorization', `Bearer ${a1}`);
  expect(complete.status).toBe(201);

  const handover = await request(app)
    .post(`/projects/${projectId}/handovers`)
    .set('authorization', `Bearer ${a1}`)
    .send({ summary: '结项后交接', refs: [{ assetId: asset.body.id, version: 1 }] });
  expect(handover.status).toBe(201);
  expect(handover.body.refs[0].content).toBe('V1');
});

test('internal project assets are hidden from non-participants', async () => {
  const a1 = await login('a1');
  const b1 = await login('b1');
  const projectId = await createProject(a1, 'internal');

  const asset = await request(app)
    .post(`/projects/${projectId}/assets`)
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '内部资料', kind: 'link', content: 'https://example.com', note: '' });
  expect(asset.status).toBe(201);

  const denied = await request(app)
    .get(`/projects/${projectId}/assets`)
    .set('authorization', `Bearer ${b1}`);
  expect(denied.status).toBe(403);

  const visible = await request(app).get('/handovers').set('authorization', `Bearer ${b1}`);
  expect(visible.body.some((h: any) => h.projectId === projectId)).toBe(false);
});

test('ended participants can read public assets but cannot write', async () => {
  const a1 = await login('a1');
  const b1 = await login('b1');
  const projectId = await createProject(a1, 'public');

  const b = await pool.query("SELECT id FROM accounts WHERE username = 'b1'");
  await request(app)
    .post(`/projects/${projectId}/participants`)
    .set('authorization', `Bearer ${a1}`)
    .send({ accountId: b.rows[0].id });

  const asset = await request(app)
    .post(`/projects/${projectId}/assets`)
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '公开资料', kind: 'text', content: '内容', note: '' });
  expect(asset.status).toBe(201);

  await pool.query(
    `UPDATE memberships SET status = 'ended', ended_at = now() WHERE account_id = $1`,
    [b.rows[0].id],
  );

  const read = await request(app)
    .get(`/projects/${projectId}/assets`)
    .set('authorization', `Bearer ${b1}`);
  expect(read.status).toBe(200);

  const write = await request(app)
    .post(`/assets/${asset.body.id}/versions`)
    .set('authorization', `Bearer ${b1}`)
    .send({ kind: 'text', content: 'end update', note: '' });
  expect(write.status).toBe(403);
});

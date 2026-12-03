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

test('anchors group cross-context links without granting access', async () => {
  const a1 = await login('a1');
  const b1 = await login('b1');

  const project = await request(app)
    .post('/projects')
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '院十佳', description: '', mode: 'internal' });

  const anchor = await request(app)
    .post('/anchors')
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '院十佳 2027', description: '同一赛事的工作与记忆' });
  expect(anchor.status).toBe(201);
  expect(anchor.body.links).toEqual([]);

  const linked = await request(app)
    .post(`/anchors/${anchor.body.id}/links`)
    .set('authorization', `Bearer ${a1}`)
    .send({ kind: 'project', refId: project.body.id, label: '赛事筹备项目' });
  expect(linked.status).toBe(201);

  const external = await request(app)
    .post(`/anchors/${anchor.body.id}/links`)
    .set('authorization', `Bearer ${a1}`)
    .send({ kind: 'external', url: 'https://artflow.example/contest/1', label: 'ArtFlow 赛事' });
  expect(external.status).toBe(201);
  expect(external.body.links).toHaveLength(2);

  const list = await request(app).get('/anchors').set('authorization', `Bearer ${b1}`);
  expect(list.status).toBe(200);
  const row = list.body.find((x: any) => x.id === anchor.body.id);
  expect(row.linkCount).toBe(1);

  // Links inherit the target's authorization: no id, title or count leaks.
  const detail = await request(app)
    .get(`/anchors/${anchor.body.id}`)
    .set('authorization', `Bearer ${b1}`);
  expect(detail.status).toBe(200);
  expect(detail.body.links.map((x: any) => x.kind)).toEqual(['external']);
  expect(JSON.stringify(detail.body)).not.toContain(project.body.id);

  const creatorView = await request(app)
    .get(`/anchors/${anchor.body.id}`)
    .set('authorization', `Bearer ${a1}`);
  expect(creatorView.body.links.map((x: any) => x.kind).sort()).toEqual([
    'external',
    'project',
  ]);

  const crossLink = await request(app)
    .post(`/anchors/${anchor.body.id}/links`)
    .set('authorization', `Bearer ${b1}`)
    .send({ kind: 'project', refId: project.body.id, label: '越权关联' });
  expect(crossLink.status).toBe(403);

  const ghost = await request(app)
    .post(`/anchors/${anchor.body.id}/links`)
    .set('authorization', `Bearer ${a1}`)
    .send({ kind: 'asset', refId: '00000000-0000-4000-8000-000000000000', label: '不存在' });
  expect(ghost.status).toBe(404);

  const projectRead = await request(app)
    .get(`/projects/${project.body.id}`)
    .set('authorization', `Bearer ${b1}`);
  expect(projectRead.status).toBe(403);
});

test('an anchor without a visible link is visible only to its creator', async () => {
  const a1 = await login('a1');
  const b1 = await login('b1');
  const anchor = await request(app)
    .post('/anchors')
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '私有筹备锚点', description: '内部事项' });
  expect(anchor.status).toBe(201);

  const creatorList = await request(app).get('/anchors').set('authorization', `Bearer ${a1}`);
  expect(creatorList.body.some((x: any) => x.id === anchor.body.id)).toBe(true);

  const otherList = await request(app).get('/anchors').set('authorization', `Bearer ${b1}`);
  expect(otherList.body.some((x: any) => x.id === anchor.body.id)).toBe(false);

  const otherGet = await request(app)
    .get(`/anchors/${anchor.body.id}`)
    .set('authorization', `Bearer ${b1}`);
  expect(otherGet.status).toBe(404);

  const otherSearch = await request(app)
    .get('/search?q=' + encodeURIComponent('私有筹备'))
    .set('authorization', `Bearer ${b1}`);
  expect(otherSearch.body.some((x: any) => x.type === 'anchor' && x.id === anchor.body.id)).toBe(
    false,
  );

  const shared = await request(app)
    .post(`/anchors/${anchor.body.id}/links`)
    .set('authorization', `Bearer ${a1}`)
    .send({ kind: 'external', url: 'https://example.com/anchor', label: '公开链接' });
  expect(shared.status).toBe(201);
  const nowVisible = await request(app)
    .get(`/anchors/${anchor.body.id}`)
    .set('authorization', `Bearer ${b1}`);
  expect(nowVisible.status).toBe(200);
});

test('anchor writes require an active member; reads allow verified members', async () => {
  const a2 = await login('a2');
  const denied = await request(app)
    .post('/anchors')
    .set('authorization', `Bearer ${a2}`)
    .send({ title: '待核验不能建锚点' });
  expect(denied.status).toBe(403);

  const observer = await pool.query(
    `INSERT INTO accounts (display_name, username, password_hash, kind)
     VALUES ('观察老师', 'observer-anchor', $1, 'observer') RETURNING id`,
    [hashPassword('pass-observer-anchor')],
  );
  expect(observer.rowCount).toBe(1);
  const observerToken = await login('observer-anchor');
  const list = await request(app).get('/anchors').set('authorization', `Bearer ${observerToken}`);
  expect(list.status).toBe(200);

  const write = await request(app)
    .post('/anchors')
    .set('authorization', `Bearer ${observerToken}`)
    .send({ title: '观察者不能写' });
  expect(write.status).toBe(403);
});

test('link payloads are validated', async () => {
  const a1 = await login('a1');
  const anchor = await request(app)
    .post('/anchors')
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '校验锚点' });

  const missingUrl = await request(app)
    .post(`/anchors/${anchor.body.id}/links`)
    .set('authorization', `Bearer ${a1}`)
    .send({ kind: 'external', label: '没有网址' });
  expect(missingUrl.status).toBe(400);

  const missingRef = await request(app)
    .post(`/anchors/${anchor.body.id}/links`)
    .set('authorization', `Bearer ${a1}`)
    .send({ kind: 'memory', label: '没有引用' });
  expect(missingRef.status).toBe(400);
});

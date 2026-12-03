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

async function accountId(username: string) {
  const r = await pool.query('SELECT id FROM accounts WHERE username = $1', [username]);
  return r.rows[0].id;
}

test('public project is visible read-only to non-participants', async () => {
  const a1 = await login('a1');
  const b1 = await login('b1');

  const created = await request(app)
    .post('/projects')
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '十佳决赛协作', description: '跨部门筹备', mode: 'public' });
  expect(created.status).toBe(201);

  const own = await request(app)
    .get(`/projects/${created.body.id}`)
    .set('authorization', `Bearer ${a1}`);
  expect(own.status).toBe(200);
  expect(own.body.canWrite).toBe(true);
  expect(own.body.canManage).toBe(true);
  expect(own.body.participants.map((p: any) => p.role)).toEqual(['owner']);

  const list = await request(app).get('/projects').set('authorization', `Bearer ${b1}`);
  expect(list.status).toBe(200);
  expect(list.body.some((p: any) => p.id === created.body.id)).toBe(true);

  const cross = await request(app)
    .get(`/projects/${created.body.id}`)
    .set('authorization', `Bearer ${b1}`);
  expect(cross.status).toBe(200);
  expect(cross.body.canWrite).toBe(false);

  const denied = await request(app)
    .post(`/projects/${created.body.id}/tasks`)
    .set('authorization', `Bearer ${b1}`)
    .send({ title: '越权任务' });
  expect(denied.status).toBe(403);
});

test('owner adds participant; participant writes tasks across departments', async () => {
  const a1 = await login('a1');
  const b1 = await login('b1');
  const bId = await accountId('b1');

  const created = await request(app)
    .post('/projects')
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '跨部门任务', description: '', mode: 'internal' });

  const added = await request(app)
    .post(`/projects/${created.body.id}/participants`)
    .set('authorization', `Bearer ${a1}`)
    .send({ accountId: bId });
  expect(added.status).toBe(201);
  expect(added.body.participants.map((p: any) => p.role).sort()).toEqual(['member', 'owner']);

  const task = await request(app)
    .post(`/projects/${created.body.id}/tasks`)
    .set('authorization', `Bearer ${b1}`)
    .send({ title: '拍摄素材', assigneeId: bId, dueDate: '2026-12-20' });
  expect(task.status).toBe(201);

  const detail = await request(app)
    .get(`/projects/${created.body.id}`)
    .set('authorization', `Bearer ${b1}`);
  expect(detail.body.canWrite).toBe(true);
  expect(detail.body.tasks[0].assigneeName).toBe('B1');

  const updated = await request(app)
    .patch(`/projects/${created.body.id}/tasks/${detail.body.tasks[0].id}`)
    .set('authorization', `Bearer ${b1}`)
    .send({ status: 'done' });
  expect(updated.status).toBe(200);
  expect(updated.body.tasks[0].status).toBe('done');
});

test('internal project is hidden from non-participants', async () => {
  const a1 = await login('a1');
  const b1 = await login('b1');

  const created = await request(app)
    .post('/projects')
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '内部筹备', description: '', mode: 'internal' });

  const list = await request(app).get('/projects').set('authorization', `Bearer ${b1}`);
  expect(list.body.some((p: any) => p.id === created.body.id)).toBe(false);

  const detail = await request(app)
    .get(`/projects/${created.body.id}`)
    .set('authorization', `Bearer ${b1}`);
  expect(detail.status).toBe(403);
});

test('dependency cycles are rejected', async () => {
  const a1 = await login('a1');
  const created = await request(app)
    .post('/projects')
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '依赖测试', description: '', mode: 'public' });

  const t1 = await request(app)
    .post(`/projects/${created.body.id}/tasks`)
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '任务一' });
  const t2 = await request(app)
    .post(`/projects/${created.body.id}/tasks`)
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '任务二', dependsOn: t1.body.id });
  expect(t2.status).toBe(201);

  const cycle = await request(app)
    .patch(`/projects/${created.body.id}/tasks/${t1.body.id}`)
    .set('authorization', `Bearer ${a1}`)
    .send({ dependsOn: t2.body.id });
  expect(cycle.status).toBe(409);
});

test('complete and retrospective, then writes are closed', async () => {
  const a1 = await login('a1');
  const created = await request(app)
    .post('/projects')
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '收尾项目', description: '', mode: 'public' });

  const earlyTask = await request(app)
    .post(`/projects/${created.body.id}/tasks`)
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '结束前任务' });
  expect(earlyTask.status).toBe(201);

  const done = await request(app)
    .post(`/projects/${created.body.id}/complete`)
    .set('authorization', `Bearer ${a1}`);
  expect(done.status).toBe(201);
  expect(done.body.status).toBe('completed');

  const lateUpdate = await request(app)
    .patch(`/projects/${created.body.id}/tasks/${earlyTask.body.id}`)
    .set('authorization', `Bearer ${a1}`)
    .send({ status: 'done' });
  expect(lateUpdate.status).toBe(409);

  const participantView = await request(app)
    .get(`/projects/${created.body.id}`)
    .set('authorization', `Bearer ${a1}`);
  expect(participantView.body.canWrite).toBe(false);
  expect(participantView.body.canRetro).toBe(true);

  const b1 = await login('b1');
  const outsiderView = await request(app)
    .get(`/projects/${created.body.id}`)
    .set('authorization', `Bearer ${b1}`);
  expect(outsiderView.body.canRetro).toBe(false);

  const retro = await request(app)
    .post(`/projects/${created.body.id}/retrospective`)
    .set('authorization', `Bearer ${a1}`)
    .send({ text: '沟通充分，物料准备提前。' });
  expect(retro.status).toBe(201);
  expect(retro.body.retrospective).toContain('沟通充分');

  const lateTask = await request(app)
    .post(`/projects/${created.body.id}/tasks`)
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '结束后的任务' });
  expect(lateTask.status).toBe(409);
});

test('ended members lose project write access but keep read access', async () => {
  const a1 = await login('a1');
  const b1 = await login('b1');
  const bId = await accountId('b1');

  const created = await request(app)
    .post('/projects')
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '离任回收测试', description: '', mode: 'public' });
  await request(app)
    .post(`/projects/${created.body.id}/participants`)
    .set('authorization', `Bearer ${a1}`)
    .send({ accountId: bId });

  const before = await request(app)
    .post(`/projects/${created.body.id}/tasks`)
    .set('authorization', `Bearer ${b1}`)
    .send({ title: '离任前任务' });
  expect(before.status).toBe(201);

  await pool.query(
    `UPDATE memberships SET status = 'ended', ended_at = now() WHERE account_id = $1`,
    [bId],
  );

  const after = await request(app)
    .post(`/projects/${created.body.id}/tasks`)
    .set('authorization', `Bearer ${b1}`)
    .send({ title: '离任后任务' });
  expect(after.status).toBe(403);

  const read = await request(app)
    .get(`/projects/${created.body.id}`)
    .set('authorization', `Bearer ${b1}`);
  expect(read.status).toBe(200);

  const complete = await request(app)
    .post(`/projects/${created.body.id}/complete`)
    .set('authorization', `Bearer ${b1}`);
  expect(complete.status).toBe(403);
});

test('ended participants lose internal project access', async () => {
  const a1 = await login('a1');
  const bId = await accountId('b1');
  await pool.query(
    `UPDATE memberships SET status = 'active', ended_at = NULL WHERE account_id = $1`,
    [bId],
  );
  const b1 = await login('b1');

  const created = await request(app)
    .post('/projects')
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '内部离任测试', description: '', mode: 'internal' });
  await request(app)
    .post(`/projects/${created.body.id}/participants`)
    .set('authorization', `Bearer ${a1}`)
    .send({ accountId: bId });

  expect(
    (
      await request(app)
        .get(`/projects/${created.body.id}`)
        .set('authorization', `Bearer ${b1}`)
    ).status,
  ).toBe(200);

  await pool.query(
    `UPDATE memberships SET status = 'ended', ended_at = now() WHERE account_id = $1`,
    [bId],
  );

  const detail = await request(app)
    .get(`/projects/${created.body.id}`)
    .set('authorization', `Bearer ${b1}`);
  expect(detail.status).toBe(403);

  const list = await request(app).get('/projects').set('authorization', `Bearer ${b1}`);
  expect(list.status).toBe(200);
  expect(list.body.some((p: any) => p.id === created.body.id)).toBe(false);
});

test('pending accounts cannot list projects', async () => {
  const a2 = await login('a2');
  const res = await request(app).get('/projects').set('authorization', `Bearer ${a2}`);
  expect(res.status).toBe(403);
});

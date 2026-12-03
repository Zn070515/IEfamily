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

test('every consumer hides an internal project once the member leaves', async () => {
  const a1 = await login('a1');
  const b1 = await login('b1');
  const b1Id = (await pool.query("SELECT id FROM accounts WHERE username = 'b1'")).rows[0].id;

  const project = await request(app)
    .post('/projects')
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '跨域一致性项目', description: '', mode: 'internal' });
  await request(app)
    .post(`/projects/${project.body.id}/participants`)
    .set('authorization', `Bearer ${a1}`)
    .send({ accountId: b1Id });

  const due = new Date(Date.now() + 2 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  await request(app)
    .post(`/projects/${project.body.id}/tasks`)
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '一致性任务', assigneeId: b1Id, dueDate: due });

  const file = await request(app)
    .post(`/projects/${project.body.id}/assets/file`)
    .set('authorization', `Bearer ${a1}`)
    .field('title', '一致性文件')
    .attach('file', Buffer.from('consistent bytes'), {
      filename: 'consistent.txt',
      contentType: 'text/plain',
    });
  const fileId = file.body.versions[0].fileId;

  const anchor = await request(app)
    .post('/anchors')
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '一致性锚点' });
  await request(app)
    .post(`/anchors/${anchor.body.id}/links`)
    .set('authorization', `Bearer ${a1}`)
    .send({ kind: 'project', refId: project.body.id, label: '内部项目' });

  // While active and participating, every surface resolves the resource.
  const beforeProject = await request(app)
    .get(`/projects/${project.body.id}`)
    .set('authorization', `Bearer ${b1}`);
  expect(beforeProject.status).toBe(200);
  const beforeSchedule = await request(app).get('/schedule/me').set('authorization', `Bearer ${b1}`);
  expect(beforeSchedule.body.some((x: any) => x.title === '一致性任务')).toBe(true);
  const beforeInbox = await request(app).get('/inbox/me').set('authorization', `Bearer ${b1}`);
  expect(beforeInbox.body.items.some((x: any) => x.title === '一致性任务')).toBe(true);
  const beforeAnchor = await request(app)
    .get(`/anchors/${anchor.body.id}`)
    .set('authorization', `Bearer ${b1}`);
  expect(beforeAnchor.body.links).toHaveLength(1);
  const beforeFile = await request(app)
    .get(`/files/${fileId}`)
    .set('authorization', `Bearer ${b1}`);
  expect(beforeFile.status).toBe(200);

  await pool.query(
    `UPDATE memberships SET status = 'ended', ended_at = now() WHERE account_id = $1`,
    [b1Id],
  );

  const projectAfter = await request(app)
    .get(`/projects/${project.body.id}`)
    .set('authorization', `Bearer ${b1}`);
  expect(projectAfter.status).toBe(403);

  const scheduleAfter = await request(app).get('/schedule/me').set('authorization', `Bearer ${b1}`);
  expect(JSON.stringify(scheduleAfter.body)).not.toContain('一致性任务');
  expect(JSON.stringify(scheduleAfter.body)).not.toContain('跨域一致性项目');

  const inboxAfter = await request(app).get('/inbox/me').set('authorization', `Bearer ${b1}`);
  expect(inboxAfter.status).toBe(200);
  expect(JSON.stringify(inboxAfter.body)).not.toContain('一致性任务');

  const anchorAfter = await request(app)
    .get(`/anchors/${anchor.body.id}`)
    .set('authorization', `Bearer ${b1}`);
  expect(anchorAfter.body.links).toHaveLength(0);
  expect(JSON.stringify(anchorAfter.body)).not.toContain(project.body.id);

  const assetsAfter = await request(app)
    .get(`/projects/${project.body.id}/assets`)
    .set('authorization', `Bearer ${b1}`);
  expect(assetsAfter.status).toBe(403);

  const fileAfter = await request(app)
    .get(`/files/${fileId}`)
    .set('authorization', `Bearer ${b1}`);
  expect(fileAfter.status).toBe(403);
});

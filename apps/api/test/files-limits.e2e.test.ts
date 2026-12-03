import { test, expect, beforeAll } from 'vitest';
import request from 'supertest';

// Config is read at import time, so set limits before loading the app.
process.env.MAX_UPLOAD_BYTES = '1024';
process.env.PROJECT_UPLOAD_QUOTA_BYTES = '600';
process.env.ACCOUNT_DAILY_UPLOAD_BYTES = '100000';
process.env.ACCOUNT_DAILY_UPLOAD_COUNT = '100';
process.env.DOWNLOAD_RATE_PER_MINUTE = '2';

const { createApp } = await import('./setup');
const { resetAndSeed } = await import('./helpers');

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

async function createProject(token: string) {
  const r = await request(app)
    .post('/projects')
    .set('authorization', `Bearer ${token}`)
    .send({ title: `限额项目-${Date.now()}`, description: '', mode: 'public' });
  return r.body.id;
}

async function uploadText(token: string, projectId: string, size: number, name: string) {
  return request(app)
    .post(`/projects/${projectId}/assets/file`)
    .set('authorization', `Bearer ${token}`)
    .field('title', `文件-${size}`)
    .attach('file', Buffer.alloc(size, 0x61), {
      filename: name,
      contentType: 'text/plain',
    });
}

test('per-file cap returns 413', async () => {
  const a1 = await login('a1');
  const projectId = await createProject(a1);
  const tooBig = await uploadText(a1, projectId, 2000, 'big.txt');
  expect(tooBig.status).toBe(413);
});

test('project quota is enforced under concurrent-ish sequential uploads', async () => {
  const a1 = await login('a1');
  const projectId = await createProject(a1);

  const first = await uploadText(a1, projectId, 500, 'a.txt');
  expect(first.status).toBe(201);

  const second = await uploadText(a1, projectId, 200, 'b.txt');
  expect(second.status).toBe(413);
  expect(second.body.message).toContain('quota');
});

test('download rate limit returns 429', async () => {
  const a1 = await login('a1');
  const projectId = await createProject(a1);
  const uploaded = await uploadText(a1, projectId, 100, 'c.txt');
  const fileId = uploaded.body.versions[0].fileId;

  const one = await request(app).get(`/files/${fileId}`).set('authorization', `Bearer ${a1}`);
  const two = await request(app).get(`/files/${fileId}`).set('authorization', `Bearer ${a1}`);
  const three = await request(app).get(`/files/${fileId}`).set('authorization', `Bearer ${a1}`);
  expect(one.status).toBe(200);
  expect(two.status).toBe(200);
  expect(three.status).toBe(429);
});

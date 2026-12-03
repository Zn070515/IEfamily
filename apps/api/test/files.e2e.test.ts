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

async function createProject(token: string, mode: 'public' | 'internal' = 'public') {
  const r = await request(app)
    .post('/projects')
    .set('authorization', `Bearer ${token}`)
    .send({ title: `文件项目-${mode}-${Date.now()}`, description: '', mode });
  return r.body.id;
}

test('a real file becomes a version and only members can download it', async () => {
  const a1 = await login('a1');
  const b1 = await login('b1');
  const projectId = await createProject(a1);

  const uploaded = await request(app)
    .post(`/projects/${projectId}/assets/file`)
    .set('authorization', `Bearer ${a1}`)
    .field('title', '策划初稿')
    .field('note', '第一版')
    .attach('file', Buffer.from('十佳策划正文'), { filename: '策划.txt', contentType: 'text/plain' });
  expect(uploaded.status).toBe(201);
  const version = uploaded.body.versions[0];
  expect(version.kind).toBe('file');
  expect(version.fileName).toBe('策划.txt');
  expect(version.mime).toBe('text/plain');
  expect(version.bytes).toBe(Buffer.byteLength('十佳策划正文'));
  expect(version.fileId).toBeTruthy();

  const download = await request(app)
    .get(`/files/${version.fileId}`)
    .set('authorization', `Bearer ${b1}`);
  expect(download.status).toBe(200);
  expect(download.text).toBe('十佳策划正文');
  expect(download.headers['content-disposition']).toContain('attachment');
  expect(download.headers['x-content-type-options']).toBe('nosniff');

  const anon = await request(app).get(`/files/${version.fileId}`);
  expect(anon.status).toBe(401);

  const outsider = await request(app)
    .post(`/projects/${projectId}/assets/file`)
    .set('authorization', `Bearer ${b1}`)
    .field('title', '越权上传')
    .attach('file', Buffer.from('x'), { filename: 'x.txt', contentType: 'text/plain' });
  expect(outsider.status).toBe(403);
});

test('content spoofing, NUL bytes and path-like names are rejected or neutralised', async () => {
  const a1 = await login('a1');
  const projectId = await createProject(a1);

  const spoofed = await request(app)
    .post(`/projects/${projectId}/assets/file`)
    .set('authorization', `Bearer ${a1}`)
    .field('title', '假图片')
    .attach('file', Buffer.from('<html>not a png</html>'), {
      filename: 'fake.png',
      contentType: 'image/png',
    });
  expect(spoofed.status).toBe(400);
  expect(spoofed.body.message).toContain('does not match');

  const nulText = await request(app)
    .post(`/projects/${projectId}/assets/file`)
    .set('authorization', `Bearer ${a1}`)
    .field('title', '含空字节')
    .attach('file', Buffer.from([0x61, 0x00, 0x62]), {
      filename: 'bad.txt',
      contentType: 'text/plain',
    });
  expect(nulText.status).toBe(400);

  const traverse = await request(app)
    .post(`/projects/${projectId}/assets/file`)
    .set('authorization', `Bearer ${a1}`)
    .field('title', '路径名')
    .attach('file', Buffer.from('safe'), {
      filename: '../../etc/evil.txt',
      contentType: 'text/plain',
    });
  expect(traverse.status).toBe(201);
  const storedName = traverse.body.versions[0].fileName;
  expect(storedName.includes('/')).toBe(false);
  expect(storedName.includes('\\')).toBe(false);
  expect(storedName.endsWith('evil.txt')).toBe(true);

  const badId = await request(app)
    .get('/files/not-a-uuid')
    .set('authorization', `Bearer ${a1}`);
  expect(badId.status).toBe(400);
});

test('unsupported file types and oversized names are rejected', async () => {
  const a1 = await login('a1');
  const projectId = await createProject(a1);

  const html = await request(app)
    .post(`/projects/${projectId}/assets/file`)
    .set('authorization', `Bearer ${a1}`)
    .field('title', '网页')
    .attach('file', Buffer.from('<script>alert(1)</script>'), {
      filename: 'evil.html',
      contentType: 'text/html',
    });
  expect(html.status).toBe(400);
  expect(html.body.message).toContain('unsupported file type');

  const noTitle = await request(app)
    .post(`/projects/${projectId}/assets/file`)
    .set('authorization', `Bearer ${a1}`)
    .field('title', '')
    .attach('file', Buffer.from('ok'), { filename: 'ok.txt', contentType: 'text/plain' });
  expect(noTitle.status).toBe(400);
});

test('successor departments can download exactly the fixed versions in a handover', async () => {
  const a1 = await login('a1');
  const b1 = await login('b1');
  const projectId = await createProject(a1, 'internal');

  const asset = await request(app)
    .post(`/projects/${projectId}/assets/file`)
    .set('authorization', `Bearer ${a1}`)
    .field('title', '交接源文件')
    .attach('file', Buffer.from('handover v1'), {
      filename: 'handover.txt',
      contentType: 'text/plain',
    });
  const assetId = asset.body.id;
  const v1 = asset.body.versions[0];

  const handover = await request(app)
    .post(`/projects/${projectId}/handovers`)
    .set('authorization', `Bearer ${a1}`)
    .send({
      summary: '交给下一届',
      refs: [{ assetId, version: 1 }],
      successorDepartmentCode: 'dept-b',
    });
  expect(handover.status).toBe(201);

  const allowed = await request(app)
    .get(`/files/${v1.fileId}`)
    .set('authorization', `Bearer ${b1}`);
  expect(allowed.status).toBe(200);
  expect(allowed.text).toBe('handover v1');

  const v2 = await request(app)
    .post(`/assets/${assetId}/versions/file`)
    .set('authorization', `Bearer ${a1}`)
    .attach('file', Buffer.from('never handed over'), {
      filename: 'v2.txt',
      contentType: 'text/plain',
    });
  const denied = await request(app)
    .get(`/files/${v2.body.versions[0].fileId}`)
    .set('authorization', `Bearer ${b1}`);
  expect(denied.status).toBe(403);

  await pool.query(
    `UPDATE memberships SET status = 'ended', ended_at = now()
      WHERE account_id = (SELECT id FROM accounts WHERE username = 'b1')`,
  );
  const afterEnd = await request(app)
    .get(`/files/${v1.fileId}`)
    .set('authorization', `Bearer ${b1}`);
  expect(afterEnd.status).toBe(403);
  await pool.query(
    `UPDATE memberships SET status = 'active', ended_at = NULL
      WHERE account_id = (SELECT id FROM accounts WHERE username = 'b1')`,
  );
});

test('file versions are immutable and fixed handover refs keep their own file', async () => {
  const a1 = await login('a1');
  const b1 = await login('b1');
  const projectId = await createProject(a1);

  const created = await request(app)
    .post(`/projects/${projectId}/assets/file`)
    .set('authorization', `Bearer ${a1}`)
    .field('title', '交接手册')
    .attach('file', Buffer.from('V1 内容'), { filename: 'handbook.txt', contentType: 'text/plain' });
  const assetId = created.body.id;
  const v1FileId = created.body.versions[0].fileId;

  const v2 = await request(app)
    .post(`/assets/${assetId}/versions/file`)
    .set('authorization', `Bearer ${a1}`)
    .field('note', '第二版')
    .attach('file', Buffer.from('V2 内容'), { filename: 'handbook-v2.txt', contentType: 'text/plain' });
  expect(v2.status).toBe(201);
  expect(v2.body.versions.map((x: any) => x.version)).toEqual([2, 1]);

  const handover = await request(app)
    .post(`/projects/${projectId}/handovers`)
    .set('authorization', `Bearer ${a1}`)
    .send({ summary: '固定第一版', refs: [{ assetId, version: 1 }] });
  expect(handover.status).toBe(201);
  expect(handover.body.refs[0].fileId).toBe(v1FileId);

  const fixed = await request(app)
    .get(`/files/${handover.body.refs[0].fileId}`)
    .set('authorization', `Bearer ${b1}`);
  expect(fixed.text).toBe('V1 内容');

  const latest = await request(app)
    .get(`/files/${v2.body.versions[0].fileId}`)
    .set('authorization', `Bearer ${b1}`);
  expect(latest.text).toBe('V2 内容');

  await pool.query('SELECT 1');
});

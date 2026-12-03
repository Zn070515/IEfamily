import { test, expect, beforeAll, vi } from 'vitest';
import request from 'supertest';
import { createNestApp } from './setup';
import { resetAndSeed } from './helpers';
import { HeritageService } from '../src/contexts/knowledge/heritage/heritage.service';
import { pool } from '../src/platform/db';
import { existsOnDisk } from '../src/contexts/knowledge/heritage/file-storage';
import type { SessionAccount } from '../src/platform/session-account';

let app: any;
let server: any;

beforeAll(async () => {
  await resetAndSeed();
  app = await createNestApp();
  server = app.getHttpServer();
});

async function login(username: string) {
  const r = await request(server)
    .post('/auth/login')
    .send({ username, password: `pass-${username}` });
  return r.body.token;
}

async function actorOf(username: string): Promise<SessionAccount> {
  const r = await pool.query('SELECT id, kind, department_code FROM accounts WHERE username = $1', [
    username,
  ]);
  return {
    id: r.rows[0].id,
    kind: r.rows[0].kind,
    departmentCode: r.rows[0].department_code,
  };
}

async function createProject(token: string) {
  const r = await request(server)
    .post('/projects')
    .set('authorization', `Bearer ${token}`)
    .send({ title: `补偿项目-${Date.now()}`, description: '', mode: 'public' });
  return r.body.id as string;
}

function textFile(name: string, text: string) {
  return {
    originalname: name,
    mimetype: 'text/plain',
    size: Buffer.byteLength(text),
    buffer: Buffer.from(text),
  };
}

test('a failure after commit must not delete the committed file', async () => {
  const a1 = await login('a1');
  const actor = await actorOf('a1');
  const projectId = await createProject(a1);
  const service = app.get(HeritageService);

  const spy = vi
    .spyOn(service, 'getAsset')
    .mockRejectedValueOnce(new Error('post-commit read failed'));

  await expect(
    service.createFileAsset(actor, projectId, { title: '提交后失败', note: '' }, textFile('committed.txt', 'committed bytes')),
  ).rejects.toThrow('post-commit read failed');
  spy.mockRestore();

  const assets = await service.listAssets(actor, projectId);
  expect(assets).toHaveLength(1);
  const fileId = assets[0].versions[0].fileId;
  expect(fileId).toBeTruthy();

  const row = await pool.query('SELECT storage_key FROM asset_files WHERE id = $1', [fileId]);
  expect(await existsOnDisk(row.rows[0].storage_key)).toBe(true);

  const meta = await service.fileForDownload(actor, fileId);
  expect(meta.originalName).toBe('committed.txt');
});

test('an audit failure rolls back the version instead of leaving a file-less asset', async () => {
  const a1 = await login('a1');
  const actor = await actorOf('a1');
  const projectId = await createProject(a1);
  const service = app.get(HeritageService);

  await pool.query(
    `CREATE OR REPLACE FUNCTION fail_audit() RETURNS trigger AS $$
     BEGIN RAISE EXCEPTION 'injected audit failure'; END; $$ LANGUAGE plpgsql;`,
  );
  await pool.query('DROP TRIGGER IF EXISTS fail_audit_trg ON audit_log');
  await pool.query(
    'CREATE TRIGGER fail_audit_trg BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION fail_audit()',
  );
  try {
    await expect(
      service.createFileAsset(actor, projectId, { title: '审计失败', note: '' }, textFile('audit.txt', 'audit bytes')),
    ).rejects.toThrow();
  } finally {
    await pool.query('DROP TRIGGER IF EXISTS fail_audit_trg ON audit_log');
    await pool.query('DROP FUNCTION IF EXISTS fail_audit()');
  }

  const assets = await service.listAssets(actor, projectId);
  expect(assets).toHaveLength(0);
});

test('a failure before commit still removes the orphan file', async () => {
  const a1 = await login('a1');
  const actor = await actorOf('a1');
  const projectId = await createProject(a1);
  const service = app.get(HeritageService);

  const spy = vi
    .spyOn(service as any, 'assertUploadQuota')
    .mockRejectedValueOnce(new Error('quota exploded'));

  await expect(
    service.createFileAsset(actor, projectId, { title: '提交前失败', note: '' }, textFile('rolled-back.txt', 'rolled back bytes')),
  ).rejects.toThrow('quota exploded');
  spy.mockRestore();

  const assets = await service.listAssets(actor, projectId);
  expect(assets).toHaveLength(0);
});

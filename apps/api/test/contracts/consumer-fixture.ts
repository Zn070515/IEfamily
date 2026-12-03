import request from 'supertest';
import { pool } from '../../src/platform/db';
import { hashPassword } from '../../src/contexts/membership/auth/password';

export type ConsumerName =
  | 'project'
  | 'assets'
  | 'file'
  | 'handover'
  | 'anchor'
  | 'schedule'
  | 'inbox'
  | 'search';

export type ConsumerFixture = {
  server: any;
  ownerToken: string;
  participantToken: string;
  participantId: string;
  nonParticipantToken: string;
  pendingToken: string;
  observerToken: string;
  successorToken: string;
  successorId: string;
  projectId: string;
  taskTitle: string;
  assetId: string;
  fileId: string;
  anchorId: string;
  handoverId: string;
};

async function login(server: any, username: string) {
  const r = await request(server)
    .post('/auth/login')
    .send({ username, password: `pass-${username}` });
  return r.body.token;
}

async function createMember(username: string, dept: string | null, kind = 'member') {
  const r = await pool.query(
    `INSERT INTO accounts (display_name, username, password_hash, kind, department_code)
     VALUES ($1, $1, $2, $3, $4) RETURNING id`,
    [username, hashPassword(`pass-${username}`), kind, dept],
  );
  if (dept && kind === 'member') {
    await pool.query(
      `INSERT INTO memberships (account_id, department_code, status, starts_at)
       VALUES ($1, $2, 'active', now())`,
      [r.rows[0].id, dept],
    );
  }
  return r.rows[0].id as string;
}

/**
 * One internal project with every consumer attached: a task for the
 * participant, a private file, a handover to dept-b and an anchor link.
 * Consumers are probed through the real HTTP API with real tokens.
 */
export async function buildConsumerFixture(server: any): Promise<ConsumerFixture> {
  const ownerToken = await login(server, 'a1');
  const participantToken = await login(server, 'b1');
  const pendingToken = await login(server, 'a2');
  const participantId = (await pool.query("SELECT id FROM accounts WHERE username = 'b1'"))
    .rows[0].id;

  await createMember('n1', 'dept-a');
  await createMember('observer-contract', null, 'observer');
  const successorId = await createMember('successor1', 'dept-b');
  const nonParticipantToken = await login(server, 'n1');
  const observerToken = await login(server, 'observer-contract');
  const successorToken = await login(server, 'successor1');

  const project = await request(server)
    .post('/projects')
    .set('authorization', `Bearer ${ownerToken}`)
    .send({ title: '契约内部项目', description: '', mode: 'internal' });
  const projectId = project.body.id;

  await request(server)
    .post(`/projects/${projectId}/participants`)
    .set('authorization', `Bearer ${ownerToken}`)
    .send({ accountId: participantId });

  const taskTitle = '契约任务';
  const due = new Date(Date.now() + 2 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  await request(server)
    .post(`/projects/${projectId}/tasks`)
    .set('authorization', `Bearer ${ownerToken}`)
    .send({ title: taskTitle, assigneeId: participantId, dueDate: due });

  const file = await request(server)
    .post(`/projects/${projectId}/assets/file`)
    .set('authorization', `Bearer ${ownerToken}`)
    .field('title', '契约文件')
    .attach('file', Buffer.from('contract bytes'), {
      filename: 'contract.txt',
      contentType: 'text/plain',
    });
  const assetId = file.body.id;
  const fileId = file.body.versions[0].fileId;

  const handover = await request(server)
    .post(`/projects/${projectId}/handovers`)
    .set('authorization', `Bearer ${ownerToken}`)
    .send({
      summary: '契约交接',
      refs: [{ assetId, version: 1 }],
      successorDepartmentCode: 'dept-b',
    });

  const anchor = await request(server)
    .post('/anchors')
    .set('authorization', `Bearer ${ownerToken}`)
    .send({ title: '契约锚点' });
  await request(server)
    .post(`/anchors/${anchor.body.id}/links`)
    .set('authorization', `Bearer ${ownerToken}`)
    .send({ kind: 'project', refId: projectId, label: '内部项目' });

  return {
    server,
    ownerToken,
    participantToken,
    participantId,
    nonParticipantToken,
    pendingToken,
    observerToken,
    successorToken,
    successorId,
    projectId,
    taskTitle,
    assetId,
    fileId,
    anchorId: anchor.body.id,
    handoverId: handover.body.id,
  };
}

export async function setMembershipEnded(accountId: string, ended: boolean) {
  await pool.query(
    ended
      ? `UPDATE memberships SET status = 'ended', ended_at = now() WHERE account_id = $1`
      : `UPDATE memberships SET status = 'active', ended_at = NULL WHERE account_id = $1`,
    [accountId],
  );
}

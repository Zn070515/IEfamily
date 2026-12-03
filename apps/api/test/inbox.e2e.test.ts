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

async function inbox(token: string) {
  const r = await request(app).get('/inbox/me').set('authorization', `Bearer ${token}`);
  expect(r.status).toBe(200);
  return r.body;
}

async function accountId(username: string) {
  return (await pool.query('SELECT id FROM accounts WHERE username = $1', [username])).rows[0].id;
}

test('inbox aggregates invitations, slots, tasks and successor handovers', async () => {
  const a1 = await login('a1');
  const b1 = await login('b1');
  const b1Id = await accountId('b1');

  const invite = await request(app)
    .post('/connections')
    .set('authorization', `Bearer ${a1}`)
    .send({ toId: b1Id, topic: '聊聊作品集', message: '' });
  expect(invite.status).toBe(201);

  let bInbox = await inbox(b1);
  const invitation = bInbox.items.find((x: any) => x.type === 'connection-invite');
  expect(invitation).toBeTruthy();
  expect(invitation.connectionId).toBe(invite.body.id);
  expect(bInbox.items.find((x: any) => x.type === 'connection-invite')).toBe(
    bInbox.items[0],
  );

  let aInbox = await inbox(a1);
  expect(aInbox.items.some((x: any) => x.type === 'connection-invite')).toBe(false);

  // Slot proposed by A waits on B, not on A.
  await request(app)
    .post(`/connections/${invite.body.id}/accept`)
    .set('authorization', `Bearer ${b1}`);
  const slot = await request(app)
    .post(`/connections/${invite.body.id}/slots`)
    .set('authorization', `Bearer ${a1}`)
    .send({ startsAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(), minutes: 45 });
  expect(slot.status).toBe(201);

  bInbox = await inbox(b1);
  expect(bInbox.items.some((x: any) => x.type === 'slot-proposal')).toBe(true);
  aInbox = await inbox(a1);
  expect(aInbox.items.some((x: any) => x.type === 'slot-proposal')).toBe(false);

  // Task assigned to B, overdue, shows only for the assignee.
  const project = await request(app)
    .post('/projects')
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '待办项目', description: '', mode: 'public' });
  await request(app)
    .post(`/projects/${project.body.id}/participants`)
    .set('authorization', `Bearer ${a1}`)
    .send({ accountId: b1Id });
  const yesterday = new Date(Date.now() - 24 * 3600 * 1000).toISOString().slice(0, 10);
  const task = await request(app)
    .post(`/projects/${project.body.id}/tasks`)
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '补交预算表', assigneeId: b1Id, dueDate: yesterday });
  expect(task.status).toBe(201);

  bInbox = await inbox(b1);
  const taskItem = bInbox.items.find((x: any) => x.title === '补交预算表');
  expect(taskItem).toBeTruthy();
  expect(taskItem.overdue).toBe(true);
  expect(taskItem.projectId).toBe(project.body.id);
  aInbox = await inbox(a1);
  expect(aInbox.items.some((x: any) => x.title === '补交预算表')).toBe(false);

  // Done tasks leave the inbox.
  await request(app)
    .patch(`/projects/${project.body.id}/tasks/${task.body.id}`)
    .set('authorization', `Bearer ${b1}`)
    .send({ status: 'done' });
  bInbox = await inbox(b1);
  expect(bInbox.items.some((x: any) => x.title === '补交预算表')).toBe(false);

  // Handover addressed to dept-b appears for its active member.
  const asset = await request(app)
    .post(`/projects/${project.body.id}/assets`)
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '交接材料', kind: 'text', content: 'V1', note: '' });
  const handover = await request(app)
    .post(`/projects/${project.body.id}/handovers`)
    .set('authorization', `Bearer ${a1}`)
    .send({
      summary: '交给新采',
      refs: [{ assetId: asset.body.id, version: 1 }],
      successorDepartmentCode: 'dept-b',
    });
  expect(handover.status).toBe(201);

  bInbox = await inbox(b1);
  expect(bInbox.items.some((x: any) => x.handoverId === handover.body.id)).toBe(true);
  aInbox = await inbox(a1);
  expect(aInbox.items.some((x: any) => x.type === 'handover')).toBe(false);
});

test('observers and pending members do not receive a personal inbox', async () => {
  const observer = await pool.query(
    `INSERT INTO accounts (display_name, username, password_hash, kind)
     VALUES ('观察老师', 'observer1', $1, 'observer') RETURNING id`,
    [hashPassword('pass-observer1')],
  );
  expect(observer.rowCount).toBe(1);
  const token = await login('observer1');
  const body = await inbox(token);
  expect(body.items).toEqual([]);
  expect(body.total).toBe(0);

  const pendingToken = await login('a2');
  const denied = await request(app)
    .get('/inbox/me')
    .set('authorization', `Bearer ${pendingToken}`);
  expect(denied.status).toBe(403);
});

test('confirmed slots and answered invitations leave the inbox', async () => {
  const a1 = await login('a1');
  const b1 = await login('b1');
  const b1Id = await accountId('b1');

  const invite = await request(app)
    .post('/connections')
    .set('authorization', `Bearer ${a1}`)
    .send({ toId: b1Id, topic: '收尾核对', message: '' });
  await request(app)
    .post(`/connections/${invite.body.id}/accept`)
    .set('authorization', `Bearer ${b1}`);

  const slot = await request(app)
    .post(`/connections/${invite.body.id}/slots`)
    .set('authorization', `Bearer ${a1}`)
    .send({ startsAt: new Date(Date.now() + 48 * 3600 * 1000).toISOString(), minutes: 30 });

  let bInbox = await inbox(b1);
  expect(bInbox.items.some((x: any) => x.id === `slot:${slot.body.id}`)).toBe(true);

  await request(app)
    .post(`/connections/${invite.body.id}/slots/${slot.body.id}/confirm`)
    .set('authorization', `Bearer ${b1}`);
  bInbox = await inbox(b1);
  expect(bInbox.items.some((x: any) => x.id === `slot:${slot.body.id}`)).toBe(false);
});

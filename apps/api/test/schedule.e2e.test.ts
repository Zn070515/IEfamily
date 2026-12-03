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

async function makeActive(username: string, dept: string) {
  const r = await pool.query(
    `INSERT INTO accounts (display_name, username, password_hash, kind, department_code)
     VALUES ($1, $1, $2, 'member', $3) RETURNING id`,
    [username, hashPassword(`pass-${username}`), dept],
  );
  await pool.query(
    `INSERT INTO memberships (account_id, department_code, status, starts_at)
     VALUES ($1, $2, 'active', now())`,
    [r.rows[0].id, dept],
  );
}

async function acceptedConnection() {
  const a1 = await login('a1');
  const b1 = await login('b1');
  const b = await pool.query("SELECT id FROM accounts WHERE username = 'b1'");
  const invite = await request(app)
    .post('/connections')
    .set('authorization', `Bearer ${a1}`)
    .send({ toId: b.rows[0].id, topic: '约时间交流', message: '' });
  await request(app)
    .post(`/connections/${invite.body.id}/accept`)
    .set('authorization', `Bearer ${b1}`);
  return { id: invite.body.id, a1, b1 };
}

test('participants can propose and confirm one slot; others are declined', async () => {
  const { id, a1, b1 } = await acceptedConnection();
  const first = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
  const second = new Date(Date.now() + 48 * 3600 * 1000).toISOString();

  const s1 = await request(app)
    .post(`/connections/${id}/slots`)
    .set('authorization', `Bearer ${a1}`)
    .send({ startsAt: first, minutes: 60 });
  expect(s1.status).toBe(201);
  expect(s1.body.status).toBe('proposed');

  const s2 = await request(app)
    .post(`/connections/${id}/slots`)
    .set('authorization', `Bearer ${b1}`)
    .send({ startsAt: second, minutes: 90 });
  expect(s2.status).toBe(201);

  const confirmed = await request(app)
    .post(`/connections/${id}/slots/${s1.body.id}/confirm`)
    .set('authorization', `Bearer ${b1}`);
  expect(confirmed.status).toBe(201);
  const statuses = Object.fromEntries(confirmed.body.map((s: any) => [s.id, s.status]));
  expect(statuses[s1.body.id]).toBe('confirmed');
  expect(statuses[s2.body.id]).toBe('declined');

  await makeActive('a9', 'dept-a');
  const outsider = await login('a9');
  const denied = await request(app)
    .post(`/connections/${id}/slots`)
    .set('authorization', `Bearer ${outsider}`)
    .send({ startsAt: first, minutes: 60 });
  expect(denied.status).toBe(403);
});

test('a slot in the past is rejected', async () => {
  const { id, a1 } = await acceptedConnection();
  const past = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const rejected = await request(app)
    .post(`/connections/${id}/slots`)
    .set('authorization', `Bearer ${a1}`)
    .send({ startsAt: past, minutes: 30 });
  expect(rejected.status).toBe(409);
});

test('the proposer cannot confirm their own slot', async () => {
  const { id, a1 } = await acceptedConnection();
  const starts = new Date(Date.now() + 72 * 3600 * 1000).toISOString();
  const slot = await request(app)
    .post(`/connections/${id}/slots`)
    .set('authorization', `Bearer ${a1}`)
    .send({ startsAt: starts, minutes: 30 });
  expect(slot.status).toBe(201);

  const selfConfirm = await request(app)
    .post(`/connections/${id}/slots/${slot.body.id}/confirm`)
    .set('authorization', `Bearer ${a1}`);
  expect(selfConfirm.status).toBe(403);

  const list = await request(app)
    .get(`/connections/${id}/slots`)
    .set('authorization', `Bearer ${a1}`);
  expect(list.body.find((s: any) => s.id === slot.body.id).mine).toBe(true);
});

test('cancelling a confirmed time allows rescheduling', async () => {
  const { id, a1, b1 } = await acceptedConnection();
  const s1 = await request(app)
    .post(`/connections/${id}/slots`)
    .set('authorization', `Bearer ${a1}`)
    .send({ startsAt: new Date(Date.now() + 3600_000).toISOString(), minutes: 30 });
  await request(app)
    .post(`/connections/${id}/slots/${s1.body.id}/confirm`)
    .set('authorization', `Bearer ${b1}`)
    .send({});

  const cancelled = await request(app)
    .post(`/connections/${id}/slots/${s1.body.id}/cancel`)
    .set('authorization', `Bearer ${a1}`)
    .send({});
  expect(cancelled.status).toBe(201);
  expect(cancelled.body.find((x: any) => x.id === s1.body.id).status).toBe('cancelled');

  const s2 = await request(app)
    .post(`/connections/${id}/slots`)
    .set('authorization', `Bearer ${a1}`)
    .send({ startsAt: new Date(Date.now() + 7200_000).toISOString(), minutes: 30 });
  expect(s2.status).toBe(201);

  const confirmed = await request(app)
    .post(`/connections/${id}/slots/${s2.body.id}/confirm`)
    .set('authorization', `Bearer ${b1}`)
    .send({});
  expect(confirmed.status).toBe(201);
});

test('past proposals never enter the inbox', async () => {
  const { id, a1, b1 } = await acceptedConnection();
  const a1Id = (await pool.query("SELECT id FROM accounts WHERE username = 'a1'")).rows[0].id;
  const past = await pool.query(
    `INSERT INTO connection_slots (connection_id, proposed_by, starts_at, status)
     VALUES ($1, $2, now() - interval '2 hours', 'proposed') RETURNING id`,
    [id, a1Id],
  );

  const inbox = await request(app).get('/inbox/me').set('authorization', `Bearer ${b1}`);
  expect(inbox.body.items.some((x: any) => x.id === `slot:${past.rows[0].id}`)).toBe(false);
});

test('a confirmed connection rejects new proposals and expired slots cannot be confirmed', async () => {
  const { id, a1, b1 } = await acceptedConnection();
  const s1 = await request(app)
    .post(`/connections/${id}/slots`)
    .set('authorization', `Bearer ${a1}`)
    .send({ startsAt: new Date(Date.now() + 3600_000).toISOString(), minutes: 30 });
  const confirmed = await request(app)
    .post(`/connections/${id}/slots/${s1.body.id}/confirm`)
    .set('authorization', `Bearer ${b1}`);
  expect(confirmed.status).toBe(201);

  const extra = await request(app)
    .post(`/connections/${id}/slots`)
    .set('authorization', `Bearer ${b1}`)
    .send({ startsAt: new Date(Date.now() + 7200_000).toISOString(), minutes: 30 });
  expect(extra.status).toBe(409);

  const fresh = await acceptedConnection();
  const a1Id = (await pool.query("SELECT id FROM accounts WHERE username = 'a1'")).rows[0].id;
  const expired = await pool.query(
    `INSERT INTO connection_slots (connection_id, proposed_by, starts_at, status)
     VALUES ($1, $2, now() - interval '1 hour', 'proposed') RETURNING id`,
    [fresh.id, a1Id],
  );
  const late = await request(app)
    .post(`/connections/${fresh.id}/slots/${expired.rows[0].id}/confirm`)
    .set('authorization', `Bearer ${fresh.b1}`);
  expect(late.status).toBe(409);
});

test('a second confirmation cannot create a second confirmed time', async () => {
  const { id, a1, b1 } = await acceptedConnection();
  const first = new Date(Date.now() + 96 * 3600 * 1000).toISOString();
  const second = new Date(Date.now() + 120 * 3600 * 1000).toISOString();

  const s1 = await request(app)
    .post(`/connections/${id}/slots`)
    .set('authorization', `Bearer ${a1}`)
    .send({ startsAt: first, minutes: 30 });
  const s2 = await request(app)
    .post(`/connections/${id}/slots`)
    .set('authorization', `Bearer ${b1}`)
    .send({ startsAt: second, minutes: 30 });
  expect(s1.status).toBe(201);
  expect(s2.status).toBe(201);

  const confirmed = await request(app)
    .post(`/connections/${id}/slots/${s1.body.id}/confirm`)
    .set('authorization', `Bearer ${b1}`);
  expect(confirmed.status).toBe(201);

  const revive = await request(app)
    .post(`/connections/${id}/slots/${s2.body.id}/confirm`)
    .set('authorization', `Bearer ${a1}`);
  expect(revive.status).toBe(409);

  const list = await request(app)
    .get(`/connections/${id}/slots`)
    .set('authorization', `Bearer ${a1}`);
  expect(list.body.filter((x: any) => x.status === 'confirmed')).toHaveLength(1);
  expect(list.body.find((x: any) => x.id === s2.body.id).status).toBe('declined');
});

test('ended participants stop seeing internal project tasks in the agenda', async () => {
  const a1 = await login('a1');
  const b1 = await login('b1');
  const b1Id = (await pool.query("SELECT id FROM accounts WHERE username = 'b1'")).rows[0].id;

  const project = await request(app)
    .post('/projects')
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '离任后的内部项目', description: '', mode: 'internal' });
  await request(app)
    .post(`/projects/${project.body.id}/participants`)
    .set('authorization', `Bearer ${a1}`)
    .send({ accountId: b1Id });
  const due = new Date(Date.now() + 2 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  const task = await request(app)
    .post(`/projects/${project.body.id}/tasks`)
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '内部收尾材料', assigneeId: b1Id, dueDate: due });
  expect(task.status).toBe(201);

  const before = await request(app).get('/schedule/me').set('authorization', `Bearer ${b1}`);
  expect(before.body.some((x: any) => x.title === '内部收尾材料')).toBe(true);

  await pool.query(
    `UPDATE memberships SET status = 'ended', ended_at = now()
      WHERE account_id = $1`,
    [b1Id],
  );

  const after = await request(app).get('/schedule/me').set('authorization', `Bearer ${b1}`);
  expect(after.status).toBe(200);
  expect(after.body.some((x: any) => x.title === '内部收尾材料')).toBe(false);
  expect(JSON.stringify(after.body)).not.toContain('离任后的内部项目');
});

test('my schedule aggregates confirmed connections and assigned tasks', async () => {
  const a1 = await login('a1');

  const schedule = await request(app).get('/schedule/me').set('authorization', `Bearer ${a1}`);
  expect(schedule.status).toBe(200);
  const connectionItem = schedule.body.find((x: any) => x.type === 'connection');
  expect(connectionItem).toBeTruthy();
  expect(connectionItem.meta).toContain('分钟');

  const project = await request(app)
    .post('/projects')
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '日程项目', description: '', mode: 'public' });
  const a1Id = (await pool.query("SELECT id FROM accounts WHERE username = 'a1'")).rows[0].id;
  const due = new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  const task = await request(app)
    .post(`/projects/${project.body.id}/tasks`)
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '交材料', assigneeId: a1Id, dueDate: due });
  expect(task.status).toBe(201);

  const after = await request(app).get('/schedule/me').set('authorization', `Bearer ${a1}`);
  const taskItem = after.body.find((x: any) => x.type === 'task' && x.title === '交材料');
  expect(taskItem).toBeTruthy();
  expect(new Date(taskItem.at).toLocaleDateString('sv-SE')).toBe(due);
});

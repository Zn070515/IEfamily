import { test, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../setup';
import { resetAndSeed } from '../helpers';
import { pool } from '../../src/platform/db';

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

async function acceptedConnection() {
  const a1 = await login('a1');
  const b1 = await login('b1');
  const b1Id = (await pool.query("SELECT id FROM accounts WHERE username = 'b1'")).rows[0].id;
  const invite = await request(app)
    .post('/connections')
    .set('authorization', `Bearer ${a1}`)
    .send({ toId: b1Id, topic: '状态机契约', message: '' });
  await request(app)
    .post(`/connections/${invite.body.id}/accept`)
    .set('authorization', `Bearer ${b1}`)
    .send({});
  return { id: invite.body.id, a1, b1 };
}

test('an accepted connection cannot be accepted again', async () => {
  const { id, b1 } = await acceptedConnection();
  const again = await request(app)
    .post(`/connections/${id}/accept`)
    .set('authorization', `Bearer ${b1}`)
    .send({});
  expect(again.status).toBe(409);

  const state = await pool.query('SELECT status FROM connections WHERE id = $1', [id]);
  expect(state.rows[0].status).toBe('accepted');
});

test('a declined slot cannot be revived, and only one slot stays confirmed', async () => {
  const { id, a1, b1 } = await acceptedConnection();
  const s1 = await request(app)
    .post(`/connections/${id}/slots`)
    .set('authorization', `Bearer ${a1}`)
    .send({ startsAt: new Date(Date.now() + 3600_000).toISOString(), minutes: 30 });
  const s2 = await request(app)
    .post(`/connections/${id}/slots`)
    .set('authorization', `Bearer ${b1}`)
    .send({ startsAt: new Date(Date.now() + 7200_000).toISOString(), minutes: 30 });

  const confirmed = await request(app)
    .post(`/connections/${id}/slots/${s1.body.id}/confirm`)
    .set('authorization', `Bearer ${b1}`);
  expect(confirmed.status).toBe(201);

  const revive = await request(app)
    .post(`/connections/${id}/slots/${s2.body.id}/confirm`)
    .set('authorization', `Bearer ${a1}`);
  expect(revive.status).toBe(409);

  const state = await pool.query(
    `SELECT status, count(*)::int AS n FROM connection_slots
      WHERE connection_id = $1 GROUP BY status`,
    [id],
  );
  const confirmedCount = state.rows.find((x: any) => x.status === 'confirmed')?.n || 0;
  expect(confirmedCount).toBe(1);
  expect(state.rows.find((x: any) => x.status === 'declined')?.n).toBe(1);
});

test('a completed project rejects new tasks', async () => {
  const a1 = await login('a1');
  const a1Id = (await pool.query("SELECT id FROM accounts WHERE username = 'a1'")).rows[0].id;
  const project = await request(app)
    .post('/projects')
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '完成态项目', description: '', mode: 'public' });
  await request(app)
    .post(`/projects/${project.body.id}/complete`)
    .set('authorization', `Bearer ${a1}`)
    .send({});

  const rejected = await request(app)
    .post(`/projects/${project.body.id}/tasks`)
    .set('authorization', `Bearer ${a1}`)
    .send({ title: '完成后新增', assigneeId: a1Id });

  expect(rejected.status).toBe(409);
  const count = await pool.query('SELECT count(*)::int AS n FROM tasks WHERE project_id = $1', [
    project.body.id,
  ]);
  expect(count.rows[0].n).toBe(0);
});

test('a blank memory is rejected without creating a record', async () => {
  const { id, b1 } = await acceptedConnection();
  await request(app)
    .post(`/connections/${id}/complete`)
    .set('authorization', `Bearer ${b1}`)
    .send({ note: 'done' });

  const blank = await request(app)
    .post(`/connections/${id}/memory`)
    .set('authorization', `Bearer ${b1}`)
    .send({ summary: '   ' });
  expect(blank.status).toBe(400);

  const count = await pool.query('SELECT count(*)::int AS n FROM memories WHERE source_id = $1', [
    id,
  ]);
  expect(count.rows[0].n).toBe(0);
});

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
    .send({ toId: b1Id, topic: '并发契约', message: '' });
  await request(app)
    .post(`/connections/${invite.body.id}/accept`)
    .set('authorization', `Bearer ${b1}`)
    .send({});
  return { id: invite.body.id, a1, b1, b1Id };
}

test('concurrent confirmations leave exactly one confirmed slot', async () => {
  const { id, a1, b1 } = await acceptedConnection();
  const s1 = await request(app)
    .post(`/connections/${id}/slots`)
    .set('authorization', `Bearer ${a1}`)
    .send({ startsAt: new Date(Date.now() + 3600_000).toISOString(), minutes: 30 });
  const s2 = await request(app)
    .post(`/connections/${id}/slots`)
    .set('authorization', `Bearer ${b1}`)
    .send({ startsAt: new Date(Date.now() + 7200_000).toISOString(), minutes: 30 });

  const [first, second] = await Promise.all([
    request(app)
      .post(`/connections/${id}/slots/${s1.body.id}/confirm`)
      .set('authorization', `Bearer ${b1}`),
    request(app)
      .post(`/connections/${id}/slots/${s2.body.id}/confirm`)
      .set('authorization', `Bearer ${a1}`),
  ]);
  expect([first.status, second.status].sort()).toEqual([201, 409]);

  const state = await pool.query(
    `SELECT count(*)::int AS n FROM connection_slots
      WHERE connection_id = $1 AND status = 'confirmed'`,
    [id],
  );
  expect(state.rows[0].n).toBe(1);
});

test('concurrent duplicate invitations create exactly one pending row', async () => {
  const a1 = await login('a1');
  const b1Id = (await pool.query("SELECT id FROM accounts WHERE username = 'b1'")).rows[0].id;
  const send = () =>
    request(app)
      .post('/connections')
      .set('authorization', `Bearer ${a1}`)
      .send({ toId: b1Id, topic: '并发邀请', message: '' });

  const [first, second] = await Promise.all([send(), send()]);
  expect([first.status, second.status].sort()).toEqual([201, 409]);

  const rows = await pool.query(
    `SELECT count(*)::int AS n FROM connections
      WHERE from_id = (SELECT id FROM accounts WHERE username = 'a1')
        AND to_id = $1 AND status = 'invited'`,
    [b1Id],
  );
  expect(rows.rows[0].n).toBe(1);
});

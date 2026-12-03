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

async function completedConnection() {
  const a1 = await login('a1');
  const b1 = await login('b1');
  const b = await pool.query("SELECT id FROM accounts WHERE username = 'b1'");
  const invite = await request(app)
    .post('/connections')
    .set('authorization', `Bearer ${a1}`)
    .send({ toId: b.rows[0].id, topic: '摄影交流', message: '' });
  await request(app)
    .post(`/connections/${invite.body.id}/accept`)
    .set('authorization', `Bearer ${b1}`);
  await request(app)
    .post(`/connections/${invite.body.id}/complete`)
    .set('authorization', `Bearer ${b1}`)
    .send({ note: '一起外拍' });
  return { id: invite.body.id, a1, b1 };
}

test('completed connection freezes into a shared memory exactly once', async () => {
  const { id, a1, b1 } = await completedConnection();

  const created = await request(app)
    .post(`/connections/${id}/memory`)
    .set('authorization', `Bearer ${a1}`)
    .send({ summary: '第一次一起外拍' });
  expect(created.status).toBe(201);
  expect(created.body.title).toBe('摄影交流');
  expect(created.body.occurredAt).toBeTruthy();
  expect(created.body.contributions).toHaveLength(1);
  expect(created.body.contributions[0].summary).toBe('第一次一起外拍');
  expect(created.body.participants.sort()).toEqual(['A1', 'B1']);

  const blank = await request(app)
    .post(`/connections/${id}/memory`)
    .set('authorization', `Bearer ${a1}`)
    .send({ summary: '   ' });
  expect(blank.status).toBe(400);

  const duplicate = await request(app)
    .post(`/connections/${id}/memory`)
    .set('authorization', `Bearer ${b1}`)
    .send({ summary: '改写的版本' });
  expect(duplicate.body.id).toBe(created.body.id);
  expect(duplicate.body.contributions).toHaveLength(1);
  expect(duplicate.body.contributions[0].summary).toBe('第一次一起外拍');

  const contributed = await request(app)
    .post(`/memories/${created.body.id}/contributions`)
    .set('authorization', `Bearer ${b1}`)
    .send({ summary: 'B 的视角：第一次做模特' });
  expect(contributed.status).toBe(201);
  expect(contributed.body.contributions).toHaveLength(2);
  expect(
    contributed.body.contributions.some((c: any) => c.summary.includes('B 的视角')),
  ).toBe(true);

  const list = await request(app)
    .get('/memories')
    .set('authorization', `Bearer ${b1}`);
  expect(list.body.some((m: any) => m.id === created.body.id)).toBe(true);

  await makeActive('a9', 'dept-a');
  const outsider = await login('a9');
  const denied = await request(app)
    .get(`/memories/${created.body.id}`)
    .set('authorization', `Bearer ${outsider}`);
  expect(denied.status).toBe(403);
  const outsiderList = await request(app)
    .get('/memories')
    .set('authorization', `Bearer ${outsider}`);
  expect(outsiderList.body).toHaveLength(0);
});

test('finished game can be recorded as a memory by its players', async () => {
  const a1 = await login('a1');
  const room = await request(app)
    .post('/games')
    .set('authorization', `Bearer ${a1}`)
    .send({});
  expect(room.status).toBe(201);

  await pool.query(
    `UPDATE game_rooms SET status = 'finished', phase = 'finished', finished_at = now() WHERE id = $1`,
    [room.body.id],
  );

  const memory = await request(app)
    .post(`/games/${room.body.id}/memory`)
    .set('authorization', `Bearer ${a1}`)
    .send({ summary: '一局默契挑战' });
  expect(memory.status).toBe(201);
  expect(memory.body.kind).toBe('game');
  expect(memory.body.title).toBe('默契挑战');
  expect(memory.body.contributions[0].summary).toBe('一局默契挑战');

  const a9 = await login('a9');
  const denied = await request(app)
    .post(`/games/${room.body.id}/memory`)
    .set('authorization', `Bearer ${a9}`)
    .send({ summary: 'x' });
  expect(denied.status).toBe(403);
});

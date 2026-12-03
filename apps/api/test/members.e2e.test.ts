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

test('the default member list contains everyone, not just the first page', async () => {
  for (let i = 1; i <= 25; i += 1) {
    const acc = await pool.query(
      `INSERT INTO accounts (display_name, username, password_hash, kind, department_code)
       VALUES ($1, $2, $3, 'member', 'dept-a') RETURNING id`,
      [`成员${String(i).padStart(2, '0')}`, `bulk${i}`, hashPassword(`pass-bulk${i}`)],
    );
    await pool.query(
      `INSERT INTO memberships (account_id, department_code, status, starts_at)
       VALUES ($1, 'dept-a', 'active', now())`,
      [acc.rows[0].id],
    );
  }

  const a1 = await request(app)
    .post('/auth/login')
    .send({ username: 'a1', password: 'pass-a1' });
  const list = await request(app)
    .get('/members')
    .set('authorization', `Bearer ${a1.body.token}`);
  expect(list.status).toBe(200);
  expect(list.body.length).toBeGreaterThanOrEqual(25);
  expect(list.body.some((m: any) => m.displayName === '成员25')).toBe(true);
});

test('alumni members remain discoverable for mentoring', async () => {
  const alumni = await pool.query(
    `INSERT INTO accounts (display_name, username, password_hash, kind, department_code, title)
     VALUES ('往届摄影前辈', 'alumni9', $1, 'member', 'dept-a', '往届成员')
     RETURNING id`,
    [hashPassword('pass-alumni9')],
  );
  const id = alumni.rows[0].id;
  await pool.query(
    `INSERT INTO memberships (account_id, department_code, status, starts_at, ended_at)
     VALUES ($1, 'dept-a', 'ended', now() - interval '2 years', now())`,
    [id],
  );
  await pool.query(
    `INSERT INTO member_cards (account_id, headline, skills, bio)
     VALUES ($1, '毕业前拍过很多活动', ARRAY['摄影'], '可以远程交流')`,
    [id],
  );

  const a1 = await request(app)
    .post('/auth/login')
    .send({ username: 'a1', password: 'pass-a1' });
  const token = a1.body.token;

  const search = await request(app)
    .get('/members?q=%E6%91%84%E5%BD%B1')
    .set('authorization', `Bearer ${token}`);
  expect(search.status).toBe(200);
  const found = search.body.find((m: any) => m.id === id);
  expect(found).toBeTruthy();
  expect(found.current).toBe(false);
  expect(found.title).toBe('往届成员');

  const detail = await request(app)
    .get(`/members/${id}`)
    .set('authorization', `Bearer ${token}`);
  expect(detail.status).toBe(200);
  expect(detail.body.headline).toContain('拍过很多活动');
  expect(detail.body.current).toBe(false);
});

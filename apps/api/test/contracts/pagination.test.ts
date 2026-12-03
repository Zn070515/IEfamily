import { test, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../setup';
import { resetAndSeed } from '../helpers';
import { pool } from '../../src/platform/db';
import { hashPassword } from '../../src/contexts/membership/auth/password';

let app: any;
let a1 = '';

beforeAll(async () => {
  app = await createApp();
  await resetAndSeed(app);
  const login = await request(app)
    .post('/auth/login')
    .send({ username: 'a1', password: 'pass-a1' });
  a1 = login.body.token;

  for (let i = 1; i <= 6; i += 1) {
    await request(app)
      .post('/projects')
      .set('authorization', `Bearer ${a1}`)
      .send({ title: `分页项目${i}`, description: '', mode: 'public' });
  }
});

test('projects paginate with stable offsets and no overlap', async () => {
  const first = await request(app)
    .get('/projects?limit=3&offset=0')
    .set('authorization', `Bearer ${a1}`);
  const second = await request(app)
    .get('/projects?limit=3&offset=3')
    .set('authorization', `Bearer ${a1}`);
  expect(first.status).toBe(200);
  expect(second.status).toBe(200);
  expect(first.body).toHaveLength(3);
  expect(second.body).toHaveLength(3);

  const ids = new Set(first.body.map((x: any) => x.id));
  expect(second.body.some((x: any) => ids.has(x.id))).toBe(false);
});

test('member browsing paginates and caps the page size', async () => {
  for (let i = 1; i <= 4; i += 1) {
    const acc = await pool.query(
      `INSERT INTO accounts (display_name, username, password_hash, kind, department_code)
       VALUES ($1, $2, $3, 'member', 'dept-a') RETURNING id`,
      [`分页成员${i}`, `page${i}`, hashPassword('pass-page')],
    );
    await pool.query(
      `INSERT INTO memberships (account_id, department_code, status, starts_at)
       VALUES ($1, 'dept-a', 'active', now())`,
      [acc.rows[0].id],
    );
  }

  const page = await request(app)
    .get('/members?limit=2&offset=0')
    .set('authorization', `Bearer ${a1}`);
  expect(page.status).toBe(200);
  expect(page.body).toHaveLength(2);

  const capped = await request(app)
    .get('/members?limit=99999')
    .set('authorization', `Bearer ${a1}`);
  expect(capped.status).toBe(200);
  expect(capped.body.length).toBeLessThanOrEqual(100);
});

import { test, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from './setup';
import { resetAndSeed } from './helpers';
import { pool } from '../src/platform/db';
import { withInsertFailure } from './contracts/fault-injection';

let app: any;

beforeAll(async () => {
  app = await createApp();
  await resetAndSeed(app);
});

test('a failing audit rolls back the password change and keeps the old session valid', async () => {
  const login = await request(app)
    .post('/auth/login')
    .send({ username: 'a1', password: 'pass-a1' });
  const token = login.body.token;
  const before = await pool.query(
    "SELECT token_version FROM accounts WHERE username = 'a1'",
  );

  await withInsertFailure('audit_log', async () => {
    const attempt = await request(app)
      .post('/auth/password')
      .set('authorization', `Bearer ${token}`)
      .send({ currentPassword: 'pass-a1', newPassword: 'new-password-1' });
    expect(attempt.status).toBe(500);
  });

  const after = await pool.query(
    "SELECT token_version FROM accounts WHERE username = 'a1'",
  );
  expect(after.rows[0].token_version).toBe(before.rows[0].token_version);

  const oldLogin = await request(app)
    .post('/auth/login')
    .send({ username: 'a1', password: 'pass-a1' });
  expect(oldLogin.status).toBe(201);
  const newLogin = await request(app)
    .post('/auth/login')
    .send({ username: 'a1', password: 'new-password-1' });
  expect(newLogin.status).toBe(401);

  const changed = await request(app)
    .post('/auth/password')
    .set('authorization', `Bearer ${token}`)
    .send({ currentPassword: 'pass-a1', newPassword: 'new-password-1' });
  expect(changed.status).toBe(201);
  expect(changed.body.token).toBeTruthy();
});

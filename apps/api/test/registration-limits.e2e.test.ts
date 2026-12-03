import { test, expect, beforeAll } from 'vitest';
import request from 'supertest';

// Keep the test deterministic regardless of the production default.
process.env.REGISTER_PER_HOUR = '5';
const { createApp } = await import('./setup');
const { resetAndSeed } = await import('./helpers');

let app: any;

beforeAll(async () => {
  app = await createApp();
  await resetAndSeed(app);
});

async function register(username: string, ip: string) {
  return request(app)
    .post('/registrations')
    .set('x-forwarded-for', ip)
    .send({
      username,
      displayName: `申请人${username}`,
      departmentCode: 'dept-a',
      password: 'password-123',
    });
}

test('public registrations are throttled per IP', async () => {
  for (let i = 1; i <= 5; i += 1) {
    const created = await register(`reg${i}`, '7.7.7.7');
    expect(created.status).toBe(201);
  }
  const blocked = await register('reg6', '7.7.7.7');
  expect(blocked.status).toBe(429);

  const otherIp = await register('reg7', '6.6.6.6');
  expect(otherIp.status).toBe(201);
});

import { test, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from './setup';
import { resetAndSeed } from './helpers';
import { pool } from '../src/platform/db';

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

async function accountId(username: string) {
  const r = await pool.query('SELECT id FROM accounts WHERE username = $1', [username]);
  return r.rows[0].id;
}

test('member card is saved and discoverable by skill', async () => {
  const a1 = await login('a1');
  const b1 = await login('b1');

  const saved = await request(app)
    .put('/me/card')
    .set('authorization', `Bearer ${a1}`)
    .send({ headline: '会拍照的文艺部成员', skills: ['摄影', '剪辑'], bio: '可以帮做活动记录' });
  expect(saved.status).toBe(200);
  expect(saved.body.skills).toEqual(['摄影', '剪辑']);

  const search = await request(app)
    .get('/members?q=%E6%91%84%E5%BD%B1')
    .set('authorization', `Bearer ${b1}`);
  expect(search.status).toBe(200);
  const found = search.body.find((m: any) => m.displayName === 'A1');
  expect(found).toBeTruthy();
  expect(found.headline).toContain('拍照');
  expect(found.skills).toContain('摄影');
});

test('invitation flow: invite, accept, complete', async () => {
  const a1 = await login('a1');
  const b1 = await login('b1');
  const bId = await accountId('b1');

  const invite = await request(app)
    .post('/connections')
    .set('authorization', `Bearer ${a1}`)
    .send({ toId: bId, topic: '请教摄影', message: '想学活动拍摄' });
  expect(invite.status).toBe(201);
  expect(invite.body.status).toBe('invited');

  const duplicate = await request(app)
    .post('/connections')
    .set('authorization', `Bearer ${a1}`)
    .send({ toId: bId, topic: '再次邀请', message: '' });
  expect(duplicate.status).toBe(409);

  const incoming = await request(app)
    .get('/connections?box=incoming')
    .set('authorization', `Bearer ${b1}`);
  expect(incoming.body.some((c: any) => c.id === invite.body.id)).toBe(true);

  const accepted = await request(app)
    .post(`/connections/${invite.body.id}/accept`)
    .set('authorization', `Bearer ${b1}`);
  expect(accepted.status).toBe(201);
  expect(accepted.body.status).toBe('accepted');

  const completed = await request(app)
    .post(`/connections/${invite.body.id}/complete`)
    .set('authorization', `Bearer ${b1}`)
    .send({ note: '一起拍了一次活动' });
  expect(completed.status).toBe(201);
  expect(completed.body.status).toBe('completed');
});

test('only the recipient can respond', async () => {
  const a1 = await login('a1');
  const bId = await accountId('b1');

  const invite = await request(app)
    .post('/connections')
    .set('authorization', `Bearer ${a1}`)
    .send({ toId: bId, topic: '第二轮交流', message: '' });
  expect(invite.status).toBe(201);

  const selfAccept = await request(app)
    .post(`/connections/${invite.body.id}/accept`)
    .set('authorization', `Bearer ${a1}`);
  expect(selfAccept.status).toBe(403);
});

test('pending accounts cannot use the culture side', async () => {
  const a2 = await login('a2');
  const bId = await accountId('b1');

  const card = await request(app)
    .put('/me/card')
    .set('authorization', `Bearer ${a2}`)
    .send({ headline: 'x', skills: [], bio: '' });
  expect(card.status).toBe(403);

  const invite = await request(app)
    .post('/connections')
    .set('authorization', `Bearer ${a2}`)
    .send({ toId: bId, topic: 'x', message: '' });
  expect(invite.status).toBe(403);
});

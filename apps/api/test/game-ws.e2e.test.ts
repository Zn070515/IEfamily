import { test, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { NestFactory } from '@nestjs/core';
import { WebSocket } from 'ws';
import { SignJWT } from 'jose';
import { AppModule } from '../src/app.module';
import { GamesService } from '../src/contexts/experience/games/games.service';
import { attachGameServer } from '../src/contexts/experience/games/gateway';
import { resetAndSeed } from './helpers';
import { pool } from '../src/platform/db';
import { config } from '../src/platform/config';

let app: any;
let httpServer: any;
let wss: any;
let port = 0;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function connect(token?: string, code?: string) {
  const url = `ws://127.0.0.1:${port}/ws/game${code ? `?code=${code}` : ''}`;
  const ws = new WebSocket(
    url,
    token ? { headers: { authorization: `Bearer ${token}` } } : undefined,
  );
  const queue: any[] = [];
  ws.on('message', (raw) => queue.push(JSON.parse(raw.toString())));
  const opened = new Promise<void>((resolve, reject) => {
    ws.on('open', () => resolve());
    ws.on('error', reject);
  });
  const closed = new Promise<number>((resolve) => ws.on('close', (codeNumber) => resolve(codeNumber)));

  return {
    ws,
    opened,
    closed,
    send: (obj: object) => ws.send(JSON.stringify(obj)),
    next: async (type?: string, timeoutMs = 6000) => {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        const index = queue.findIndex((m) => !type || m.type === type);
        if (index >= 0) return queue.splice(index, 1)[0];
        await sleep(20);
      }
      throw new Error(`timeout waiting ${type}; queue=${queue.map((m) => m.type).join(',')}`);
    },
    close: () => ws.close(),
  };
}

async function login(username: string, password?: string) {
  const r = await request(httpServer)
    .post('/auth/login')
    .send({ username, password: password || `pass-${username}` });
  return r.body.token;
}

async function createRoom(token: string) {
  const r = await request(httpServer).post('/games').set('authorization', `Bearer ${token}`).send({});
  return r.body as { id: string; code: string };
}

beforeAll(async () => {
  await resetAndSeed();
  app = await NestFactory.create(AppModule, { logger: false });
  await app.listen(0, '127.0.0.1');
  httpServer = app.getHttpServer();
  wss = attachGameServer(httpServer, app.get(GamesService));
  port = httpServer.address().port;
});

afterAll(async () => {
  if (wss) wss.close();
  if (app) await app.close();
});

test('connections without a valid session are closed', async () => {
  const anonymous = connect();
  expect(await anonymous.closed).toBe(4401);

  const garbage = connect('not-a-token');
  expect(await garbage.closed).toBe(4401);

  const account = await pool.query(
    "SELECT id, token_version FROM accounts WHERE username = 'a1'",
  );
  const key = new TextEncoder().encode(config.sessionSecret);
  const expired = await new SignJWT({
    kind: 'member',
    ver: account.rows[0].token_version,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(account.rows[0].id)
    .setIssuedAt(Math.floor(Date.now() / 1000) - 60)
    .setExpirationTime(Math.floor(Date.now() / 1000) - 10)
    .sign(key);
  const stale = connect(expired);
  expect(await stale.closed).toBe(4401);
});

test('full room lifecycle runs over websocket and players can re-enter', async () => {
  const a1 = await login('a1');
  const b1 = await login('b1');
  const room = await createRoom(a1);

  const host = connect(a1, room.code);
  await host.opened;
  await host.next('hello');
  const waiting = await host.next('state');
  expect(waiting.state.status).toBe('waiting');
  expect(waiting.state.isHost).toBe(true);

  host.send({ type: 'start' });
  for (let round = 1; round <= 5; round += 1) {
    const r = await host.next('round');
    expect(r.state.phase).toBe('answering');
    expect(r.state.question.round).toBe(round);
    host.send({ type: 'answer', round: r.state.question.round, choice: 0 });
    const result = await host.next('result');
    if (round < 5) {
      expect(result.finished).toBe(false);
    } else {
      expect(result.finished).toBe(true);
      expect(result.scores[0].score).toBe(5);
    }
  }
  host.close();

  const rejoin = connect(a1, room.code);
  await rejoin.opened;
  const final = await rejoin.next('state');
  expect(final.state.status).toBe('finished');
  rejoin.close();

  const outsider = connect(b1, room.code);
  await outsider.opened;
  const error = await outsider.next('error');
  expect(String(error.message)).toMatch(/finished/);
  outsider.close();
});

test('timers advance an unanswered room to the end', async () => {
  const a1 = await login('a1');
  const room = await createRoom(a1);
  const host = connect(a1, room.code);
  await host.opened;
  await host.next('hello');
  await host.next('state');
  host.send({ type: 'start' });

  for (let round = 1; round <= 5; round += 1) {
    const r = await host.next('round', 5000);
    expect(r.state.question.round).toBe(round);
    const result = await host.next('result', 5000);
    expect(result.result.counts).toEqual([0, 0, 0, 0]);
    if (round === 5) expect(result.finished).toBe(true);
  }
  host.close();
});

test('mid-game joins are rejected', async () => {
  const a1 = await login('a1');
  const b1 = await login('b1');
  const room = await createRoom(a1);

  const host = connect(a1, room.code);
  await host.opened;
  await host.next('hello');
  await host.next('state');
  host.send({ type: 'start' });
  await host.next('round');

  const late = connect(b1, room.code);
  await late.opened;
  const error = await late.next('error');
  expect(String(error.message)).toMatch(/started/);
  late.close();
  host.close();
});

test('oversized websocket payloads are rejected before parsing', async () => {
  const a2 = await login('a2');
  const conn = connect(a2);
  await conn.opened;
  await conn.next('hello');

  conn.ws.send(JSON.stringify({ type: 'state', pad: 'x'.repeat(32 * 1024) }));
  const code = await Promise.race([conn.closed, sleep(2000).then(() => -1)]);
  expect(code).toBe(1009);
});

test('message floods are closed with a rate-limit code', async () => {
  const a2 = await login('a2');
  const conn = connect(a2);
  await conn.opened;
  await conn.next('hello');

  for (let i = 0; i < 100; i += 1) conn.send({ type: 'state' });
  const code = await Promise.race([conn.closed, sleep(3000).then(() => -1)]);
  expect(code).toBe(4429);
});

test('an expired token is closed on broadcast without sending a command', async () => {
  const a1 = await login('a1');
  const b = await pool.query("SELECT id, token_version FROM accounts WHERE username = 'b1'");
  const key = new TextEncoder().encode(config.sessionSecret);

  const room = await createRoom(a1);
  const host = connect(a1, room.code);
  await host.opened;
  await host.next('hello');
  await host.next('state');

  const shortLived = await new SignJWT({
    kind: 'member',
    ver: b.rows[0].token_version,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(b.rows[0].id)
    .setIssuedAt()
    .setExpirationTime('3s')
    .sign(key);

  const guest = connect(shortLived, room.code);
  await guest.opened;
  await guest.next('hello');
  await guest.next('state');

  await sleep(3200);
  host.send({ type: 'start' });

  const code = await Promise.race([guest.closed, sleep(3000).then(() => -1)]);
  expect(code).toBe(4401);
  host.close();
});

test('a password change closes an open connection without waiting for a command', async () => {
  const b1 = await login('b1');
  const conn = connect(b1);
  await conn.opened;
  await conn.next('hello');

  const changed = await request(httpServer)
    .post('/auth/password')
    .set('authorization', `Bearer ${b1}`)
    .send({ currentPassword: 'pass-b1', newPassword: 'new-pass-b1' });
  expect(changed.status).toBe(201);

  const code = await Promise.race([conn.closed, sleep(2000).then(() => -1)]);
  expect(code).toBe(4401);
});

import { test, expect, beforeAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import { pool } from '../src/platform/db';
import { resetAndSeed } from './helpers';

beforeAll(async () => {
  await resetAndSeed();
});

test('retention removes old audit rows, game rooms and pending registrations', async () => {
  const a1 = (await pool.query("SELECT id FROM accounts WHERE username = 'a1'")).rows[0].id;

  await pool.query(
    `INSERT INTO audit_log (action, target_type, target_id, created_at)
     VALUES ('OLD_ACTION', 'test', 'old', now() - interval '400 days')`,
  );

  const room = await pool.query(
    `INSERT INTO game_rooms (code, host_id, status, phase, round, question_indexes, created_at, finished_at)
     VALUES ('OLD001', $1, 'finished', 'finished', 5, '{0,1,2,3,4}', now() - interval '40 days', now() - interval '40 days')
     RETURNING id`,
    [a1],
  );
  await pool.query('INSERT INTO game_players (room_id, account_id) VALUES ($1, $2)', [
    room.rows[0].id,
    a1,
  ]);
  await pool.query(
    'INSERT INTO game_answers (room_id, round, account_id, choice) VALUES ($1, 1, $2, 0)',
    [room.rows[0].id, a1],
  );

  const pending = await pool.query(
    `INSERT INTO accounts (display_name, username, password_hash, kind, department_code)
     VALUES ('过期申请人', 'stale1', 'x', 'member', 'dept-a') RETURNING id`,
  );
  await pool.query(
    `INSERT INTO memberships (account_id, department_code, status, created_at)
     VALUES ($1, 'dept-a', 'pending', now() - interval '120 days')`,
    [pending.rows[0].id],
  );

  execFileSync(process.execPath, ['scripts/retention.mjs'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      AUDIT_RETENTION_DAYS: '365',
      GAME_RETENTION_DAYS: '30',
      PENDING_RETENTION_DAYS: '90',
    },
    stdio: 'pipe',
  });

  const audit = await pool.query("SELECT count(*)::int AS n FROM audit_log WHERE action = 'OLD_ACTION'");
  expect(audit.rows[0].n).toBe(0);

  const rooms = await pool.query("SELECT count(*)::int AS n FROM game_rooms WHERE code = 'OLD001'");
  expect(rooms.rows[0].n).toBe(0);
  const answers = await pool.query('SELECT count(*)::int AS n FROM game_answers WHERE room_id = $1', [
    room.rows[0].id,
  ]);
  expect(answers.rows[0].n).toBe(0);
  const players = await pool.query('SELECT count(*)::int AS n FROM game_players WHERE room_id = $1', [
    room.rows[0].id,
  ]);
  expect(players.rows[0].n).toBe(0);

  const account = await pool.query('SELECT count(*)::int AS n FROM accounts WHERE username = $1', [
    'stale1',
  ]);
  expect(account.rows[0].n).toBe(0);
});

test('a pending account with audit history is kept for manual review', async () => {
  const acc = await pool.query(
    `INSERT INTO accounts (display_name, username, password_hash, kind, department_code)
     VALUES ('有历史申请人', 'stale2', 'x', 'member', 'dept-a') RETURNING id`,
  );
  await pool.query(
    `INSERT INTO memberships (account_id, department_code, status, created_at)
     VALUES ($1, 'dept-a', 'pending', now() - interval '120 days')`,
    [acc.rows[0].id],
  );
  await pool.query(
    `INSERT INTO audit_log (actor_id, action, target_type, target_id, created_at)
     VALUES ($1::uuid, 'PASSWORD_CHANGED', 'account', $1::text, now() - interval '100 days')`,
    [acc.rows[0].id],
  );

  execFileSync(process.execPath, ['scripts/retention.mjs'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      AUDIT_RETENTION_DAYS: '365',
      GAME_RETENTION_DAYS: '30',
      PENDING_RETENTION_DAYS: '90',
    },
    stdio: 'pipe',
  });

  const stillThere = await pool.query(
    `SELECT a.id, m.status FROM accounts a
       JOIN memberships m ON m.account_id = a.id
      WHERE a.username = 'stale2'`,
  );
  expect(stillThere.rowCount).toBe(1);
  expect(stillThere.rows[0].status).toBe('pending');
});

test('retention respects finished_at, memories and in-progress rooms', async () => {
  const a1 = (await pool.query("SELECT id FROM accounts WHERE username = 'a1'")).rows[0].id;

  // Created long ago but finished recently: keep for the full retention window.
  await pool.query(
    `INSERT INTO game_rooms (code, host_id, status, phase, round, question_indexes, created_at, finished_at)
     VALUES ('OLDFIN', $1, 'finished', 'finished', 5, '{0,1,2,3,4}',
             now() - interval '100 days', now() - interval '1 day')`,
    [a1],
  );

  // Finished long ago but referenced by a memory: keep provenance.
  const oldMemRoom = await pool.query(
    `INSERT INTO game_rooms (code, host_id, status, phase, round, question_indexes, created_at, finished_at)
     VALUES ('OLDMEM', $1, 'finished', 'finished', 5, '{0,1,2,3,4}',
             now() - interval '40 days', now() - interval '40 days') RETURNING id`,
    [a1],
  );
  await pool.query(
    `INSERT INTO memories (kind, source_type, source_id, title, occurred_at, created_by)
     VALUES ('game', 'game_room', $1, '保留来源', now() - interval '40 days', $2)`,
    [oldMemRoom.rows[0].id, a1],
  );

  // A room still playing must not be selected at all.
  const playing = await pool.query(
    `INSERT INTO game_rooms (code, host_id, status, phase, round, question_indexes, created_at)
     VALUES ('OLDPLAY', $1, 'playing', 'answering', 1, '{0}', now() - interval '100 days')
     RETURNING id`,
    [a1],
  );

  execFileSync(process.execPath, ['scripts/retention.mjs'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      AUDIT_RETENTION_DAYS: '365',
      GAME_RETENTION_DAYS: '30',
      PENDING_RETENTION_DAYS: '90',
    },
    stdio: 'pipe',
  });

  const rooms = await pool.query(
    "SELECT code FROM game_rooms WHERE code IN ('OLDFIN','OLDMEM','OLDPLAY') ORDER BY code",
  );
  expect(rooms.rows.map((x: any) => x.code)).toEqual(['OLDFIN', 'OLDMEM', 'OLDPLAY']);
  const playingStill = await pool.query('SELECT 1 FROM game_rooms WHERE id = $1', [
    playing.rows[0].id,
  ]);
  expect(playingStill.rowCount).toBe(1);
});

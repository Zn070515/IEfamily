import { test, expect, beforeAll } from 'vitest';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { resetAndSeed } from './helpers';
import { pool } from '../src/platform/db';

beforeAll(async () => {
  await resetAndSeed();
});

test('one active membership per account is enforced by a partial unique index', async () => {
  const r = await pool.query(
    "SELECT indexdef FROM pg_indexes WHERE indexname = 'one_active_membership'",
  );
  expect(r.rowCount).toBe(1);
  expect(r.rows[0].indexdef).toMatch(/UNIQUE/);
  expect(r.rows[0].indexdef).toMatch(/WHERE/);
  expect(r.rows[0].indexdef).toMatch(/active/);
});

test('wechat bindings are unique on both sides', async () => {
  const r = await pool.query(
    `SELECT constraint_name, constraint_type
       FROM information_schema.table_constraints
      WHERE table_name = 'account_openids'`,
  );
  const types = r.rows.map((x) => `${x.constraint_name}:${x.constraint_type}`);
  expect(types.some((x) => x.startsWith('account_openids_pkey:PRIMARY KEY'))).toBe(true);
  expect(
    types.some(
      (x) => x.includes('account_id') && (x.includes('UNIQUE') || x.includes('PRIMARY KEY')),
    ) ||
      r.rows.some((x) => x.constraint_name === 'account_openids_account_id_key'),
  ).toBe(true);
});

test('one answer per player per round', async () => {
  const r = await pool.query(
    `SELECT kcu.column_name
       FROM information_schema.table_constraints tc
       JOIN information_schema.key_column_usage kcu
         ON kcu.constraint_name = tc.constraint_name
      WHERE tc.table_name = 'game_answers' AND tc.constraint_type = 'PRIMARY KEY'
      ORDER BY kcu.ordinal_position`,
  );
  expect(r.rows.map((x) => x.column_name)).toEqual(['room_id', 'round', 'account_id']);
});

test('every migration file is recorded', async () => {
  const files = readdirSync(join(__dirname, '..', 'src', 'migrations')).filter((f) =>
    f.endsWith('.sql'),
  );
  const r = await pool.query('SELECT count(*)::int AS n FROM schema_migrations');
  expect(r.rows[0].n).toBe(files.length);
});

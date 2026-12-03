import { test, expect } from 'vitest';
import { runMigrations, pool } from '../src/platform/db';

test('migrations are idempotent and create tables', async () => {
  await runMigrations();
  await runMigrations();

  const r = await pool.query(
    "select table_name from information_schema.tables where table_schema = 'public' order by 1",
  );
  const names = r.rows.map((x) => x.table_name);
  expect(names).toContain('accounts');
  expect(names).toContain('memberships');
  expect(names).toContain('work_items');
});

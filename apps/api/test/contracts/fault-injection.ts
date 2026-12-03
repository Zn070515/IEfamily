import { pool } from '../../src/platform/db';

const ALLOWED_TABLES = new Set(['audit_log', 'asset_files', 'asset_versions', 'tasks', 'connections']);

/**
 * Run `fn` while inserts into a table raise. Used to prove that a failure
 * inside or after a transaction leaves the paired non-transactional side
 * effect (for example a stored file) consistent with the database.
 */
export async function withInsertFailure(table: string, fn: () => Promise<void>) {
  if (!ALLOWED_TABLES.has(table)) throw new Error(`fault injection not allowed on ${table}`);
  const suffix = `${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  const fnName = `fail_insert_${suffix}`;
  const trgName = `fail_insert_trg_${suffix}`;

  await pool.query(
    `CREATE OR REPLACE FUNCTION ${fnName}() RETURNS trigger AS $$
     BEGIN RAISE EXCEPTION 'injected insert failure'; END; $$ LANGUAGE plpgsql;`,
  );
  await pool.query(
    `CREATE TRIGGER ${trgName} BEFORE INSERT ON ${table}
       FOR EACH ROW EXECUTE FUNCTION ${fnName}()`,
  );
  try {
    await fn();
  } finally {
    await pool.query(`DROP TRIGGER IF EXISTS ${trgName} ON ${table}`);
    await pool.query(`DROP FUNCTION IF EXISTS ${fnName}()`);
  }
}

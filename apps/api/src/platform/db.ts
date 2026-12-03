import { Pool } from 'pg';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { config } from './config';

export const pool = new Pool({
  connectionString: config.databaseUrl,
  max: config.dbPoolMax,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  options: `-c statement_timeout=${config.dbStatementTimeoutMs}`,
});

// An idle client can fail when Postgres restarts. Without a listener the
// EventEmitter error would terminate the API process.
pool.on('error', (err) => {
  console.error('idle database client error:', err.message);
});

const MIGRATION_LOCK = 481516234;

export async function runMigrations(): Promise<void> {
  const client = await pool.connect();
  try {
    // Backfills and index builds may legitimately exceed the request timeout;
    // the value is restored before the pooled connection is reused.
    await client.query('SET statement_timeout = 0');
    // Advisory locks are cooperative: a second instance waits here instead of
    // racing on schema_migrations and crashing on a duplicate row.
    await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK]);
    await migrate(client);
  } finally {
    try {
      await client.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK]);
      await client.query(`SET statement_timeout = ${config.dbStatementTimeoutMs}`);
    } finally {
      client.release();
    }
  }
}

async function migrate(client: { query: (text: string, values?: any[]) => Promise<any> }) {
  await client.query(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       name text PRIMARY KEY,
       applied_at timestamptz NOT NULL DEFAULT now()
     )`,
  );

  const dir = join(__dirname, '..', 'migrations');
  const files = readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  for (const name of files) {
    const done = await client.query('SELECT 1 FROM schema_migrations WHERE name = $1', [name]);
    if (done.rowCount) continue;

    const sql = readFileSync(join(dir, name), 'utf8');
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    }
  }
}

export async function withTx<T>(fn: (c: any) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

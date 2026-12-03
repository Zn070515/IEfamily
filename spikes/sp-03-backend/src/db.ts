import { Pool, PoolClient } from 'pg';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS departments (
  id text PRIMARY KEY,
  name text NOT NULL
);

CREATE TABLE IF NOT EXISTS accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  dept_id text NOT NULL REFERENCES departments(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id),
  dept_id text NOT NULL REFERENCES departments(id),
  status text NOT NULL CHECK (status IN ('pending','active','ended')),
  verified_by uuid REFERENCES accounts(id),
  started_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS one_active_membership
  ON memberships(account_id) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS memberships_dept ON memberships(dept_id);

CREATE TABLE IF NOT EXISTS work_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dept_id text NOT NULL REFERENCES departments(id),
  title text NOT NULL,
  created_by uuid NOT NULL REFERENCES accounts(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
`;

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: Number(process.env.DB_POOL_MAX || 10),
});

export async function initDb(): Promise<void> {
  await pool.query(SCHEMA);
}

export async function withTx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

export type ActiveMembership = {
  membership_id: string;
  account_id: string;
  dept_id: string;
  status: string;
};

export async function activeMembership(accountId: string): Promise<ActiveMembership | null> {
  const r = await pool.query(
    `SELECT id AS membership_id, account_id, dept_id, status
       FROM memberships WHERE account_id = $1 AND status = 'active' LIMIT 1`,
    [accountId],
  );
  return (r.rows[0] as ActiveMembership) || null;
}

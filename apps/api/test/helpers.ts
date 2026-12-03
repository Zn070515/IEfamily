import { pool, runMigrations } from '../src/db';
import { hashPassword } from '../src/auth/password';
import { config } from '../src/config';

export async function resetAndSeed(_app?: unknown) {
  await runMigrations();
  await pool.query('TRUNCATE audit_log, work_items, memberships, accounts, departments CASCADE');
  await pool.query(
    `INSERT INTO departments (code, name, board, kind) VALUES
       ('dept-a', '文艺部', '文化活动中心', 'department'),
       ('dept-b', '新采', 'e之蓝工作室', 'department'),
       ('presidium', '主席团', '团委学生组织', 'unit')`,
  );

  await insertAccount('a1', 'A1', 'dept-a', 'member', 'active');
  await insertAccount('b1', 'B1', 'dept-b', 'member', 'active');
  await insertAccount('a2', 'A2', 'dept-a', 'member', 'pending');
  await insertAccount(config.adminUsername, '管理员', null, 'admin', null);
}

async function insertAccount(
  username: string,
  displayName: string,
  departmentCode: string | null,
  kind: string,
  membershipStatus: 'pending' | 'active' | null,
) {
  const password = username === config.adminUsername ? config.adminPassword : `pass-${username}`;
  const r = await pool.query(
    `INSERT INTO accounts (display_name, username, password_hash, kind, department_code)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [displayName, username, hashPassword(password), kind, departmentCode],
  );
  if (membershipStatus && departmentCode) {
    await pool.query(
      `INSERT INTO memberships (account_id, department_code, status, starts_at)
       VALUES ($1, $2, $3, $4)`,
      [r.rows[0].id, departmentCode, membershipStatus, membershipStatus === 'active' ? new Date() : null],
    );
  }
}

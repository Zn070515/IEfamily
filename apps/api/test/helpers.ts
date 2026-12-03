import { pool, runMigrations } from '../src/platform/db';
import { hashPassword } from '../src/contexts/membership/auth/password';
import { config } from '../src/platform/config';

export async function resetAndSeed(_app?: unknown) {
  await runMigrations();
  await pool.query(
    'TRUNCATE audit_log, memories, memory_participants, handover_packages, asset_files, asset_versions, assets, account_openids, game_answers, game_players, game_rooms, connection_slots, connections, member_cards, anchor_links, anchors, tasks, project_participants, projects, work_items, department_layouts, modules, memberships, accounts, departments CASCADE',
  );
  await pool.query(
    `INSERT INTO departments (code, name, board, kind) VALUES
       ('dept-a', '文艺部', '文化活动中心', 'department'),
       ('dept-b', '新采', 'e之蓝工作室', 'department'),
       ('presidium', '主席团', '团委学生组织', 'unit')`,
  );

  await pool.query(
    `INSERT INTO modules (code, name, description, implemented, sort_hint) VALUES
       ('work', '部门工作', '部门普通与内部工作记录', true, 10),
       ('members', '部门成员', '本部门现任成员名录', true, 20),
       ('projects', '共享项目', '跨部门协作项目', false, 30)`,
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

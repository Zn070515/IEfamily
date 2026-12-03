import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { pool, runMigrations } from '../platform/db';
import { hashPassword } from '../contexts/membership/auth/password';
import { config } from '../platform/config';

type Dept = [code: string, name: string, board: string, kind: 'department' | 'unit'];

const DEPARTMENTS: Dept[] = [
  ['xinlian', '心理委员联合信息分会（心联）', '文化活动中心', 'department'],
  ['tiyu', '体育部', '文化活动中心', 'department'],
  ['wenyi', '文艺部', '文化活动中心', 'department'],
  ['xueke', '学科部', '团委学生组织', 'department'],
  ['zuzhi', '组织部', '团委学生组织', 'department'],
  ['qingma', '青年马克思主义者学校信息分校（青马）', '团委学生组织', 'department'],
  ['chuangshe', '创意设计小组（创设）', 'e之蓝工作室', 'department'],
  ['caiqi', '采访企划小组（采企）', 'e之蓝工作室', 'department'],
  ['xincai', '新闻采编小组（新采）', 'e之蓝工作室', 'department'],
  ['yuntui', '运营推广小组（运推）', 'e之蓝工作室', 'department'],
  ['bangongshi', '办公室', '服务发展部门', 'department'],
  ['chengzhu', '成长互助会（成助）', '服务发展部门', 'department'],
  ['zhixie', '青年志愿者协会信息分会（志协）', '服务发展部门', 'department'],
  ['presidium', '主席团', '团委学生组织', 'unit'],
];

type SeedAccount = {
  username: string;
  displayName: string;
  departmentCode: string | null;
  kind: 'member' | 'observer' | 'admin';
  membership: 'pending' | 'active' | 'ended' | null;
};

const ACCOUNTS: SeedAccount[] = [
  { username: 'a1', displayName: '文艺部现任 A1', departmentCode: 'wenyi', kind: 'member', membership: 'active' },
  { username: 'a2', displayName: '文艺部现任 A2', departmentCode: 'wenyi', kind: 'member', membership: 'active' },
  { username: 'a3', displayName: '文艺部待核验 A3', departmentCode: 'wenyi', kind: 'member', membership: 'pending' },
  { username: 'b1', displayName: '新采现任 B1', departmentCode: 'xincai', kind: 'member', membership: 'active' },
  { username: 'p1', displayName: '主席团现任 P1', departmentCode: 'presidium', kind: 'member', membership: 'active' },
  { username: 'alumni1', displayName: '文艺部往届 Alumni1', departmentCode: 'wenyi', kind: 'member', membership: 'ended' },
  { username: 'observer1', displayName: '合成观察者', departmentCode: null, kind: 'observer', membership: null },
  { username: config.adminUsername, displayName: '管理员', departmentCode: null, kind: 'admin', membership: null },
];

async function main() {
  await runMigrations();

  for (const [code, name, board, kind] of DEPARTMENTS) {
    await pool.query(
      `INSERT INTO departments (code, name, board, kind)
       VALUES ($1, $2, $3, $4) ON CONFLICT (code) DO NOTHING`,
      [code, name, board, kind],
    );
  }

  const MODULES: [string, string, string, boolean, number][] = [
    ['work', '部门工作', '部门普通与内部工作记录', true, 10],
    ['members', '部门成员', '本部门现任成员名录', true, 20],
    ['projects', '共享项目', '跨部门协作项目', true, 30],
    ['assets', '资产与传承', '文件版本、历史资产与接续', false, 40],
    ['schedule', '日程', '部门与项目时间安排', false, 50],
    ['notice', '公告', '部门公告与通知', false, 60],
    ['culture', '文化动态', '活动、故事与共同经历', false, 70],
  ];
  for (const [code, name, description, implemented, sortHint] of MODULES) {
    await pool.query(
      `INSERT INTO modules (code, name, description, implemented, sort_hint)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (code) DO UPDATE
         SET name = EXCLUDED.name,
             description = EXCLUDED.description,
             implemented = EXCLUDED.implemented,
             sort_hint = EXCLUDED.sort_hint`,
      [code, name, description, implemented, sortHint],
    );
  }

  const rosterFile = process.env.SEED_ROSTER_FILE;
  if (rosterFile) {
    const roster = JSON.parse(readFileSync(rosterFile, 'utf8')) as {
      name: string;
      dept: string;
      title?: string;
    }[];
    const known = new Set(DEPARTMENTS.map(([code]) => code));
    for (const entry of roster) {
      if (!known.has(entry.dept)) throw new Error(`unknown dept: ${entry.dept}`);
    }

    if (process.env.SEED_REPLACE === '1') {
      await pool.query(
        'TRUNCATE tasks, project_participants, projects, work_items, department_layouts, audit_log CASCADE',
      );
      await pool.query('DELETE FROM memberships');
      await pool.query("DELETE FROM accounts WHERE kind <> 'admin'");
    }

    const initialPassword = process.env.SEED_INITIAL_PASSWORD;
    if (!initialPassword) {
      throw new Error('SEED_INITIAL_PASSWORD is required when seeding a real roster');
    }
    let newMemberships = 0;
    for (const entry of roster) {
      const acc = await pool.query(
        `INSERT INTO accounts (display_name, username, password_hash, kind, department_code, title)
         VALUES ($1, $2, $3, 'member', $4, $5)
         ON CONFLICT (username) DO UPDATE
           SET display_name = EXCLUDED.display_name,
               department_code = EXCLUDED.department_code,
               title = EXCLUDED.title
         RETURNING id`,
        [entry.name, entry.name, hashPassword(initialPassword), entry.dept, entry.title || null],
      );
      const id = acc.rows[0].id;
      const existing = await pool.query(
        'SELECT 1 FROM memberships WHERE account_id = $1 LIMIT 1',
        [id],
      );
      if (!existing.rowCount) {
        await pool.query(
          `INSERT INTO memberships (account_id, department_code, status, starts_at)
           VALUES ($1, $2, 'active', now())`,
          [id, entry.dept],
        );
        newMemberships += 1;
      }
    }

    const counts = await pool.query(
      `SELECT (SELECT count(*) FROM departments) AS departments,
              (SELECT count(*) FROM accounts) AS accounts,
              (SELECT count(*) FROM memberships) AS memberships`,
    );
    console.log('roster seed complete', counts.rows[0], 'new memberships', newMemberships);
    console.log('initial password set from SEED_INITIAL_PASSWORD (not logged)');
    await pool.end();
    return;
  }

  for (const acc of ACCOUNTS) {
    const password =
      acc.username === config.adminUsername ? config.adminPassword : `pass-${acc.username}`;
    const inserted = await pool.query(
      `INSERT INTO accounts (display_name, username, password_hash, kind, department_code)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (username) DO NOTHING
       RETURNING id`,
      [acc.displayName, acc.username, hashPassword(password), acc.kind, acc.departmentCode],
    );

    const id =
      inserted.rows[0]?.id ||
      (await pool.query('SELECT id FROM accounts WHERE username = $1', [acc.username])).rows[0].id;

    if (!acc.membership || !acc.departmentCode) continue;

    const existing = await pool.query(
      'SELECT 1 FROM memberships WHERE account_id = $1 LIMIT 1',
      [id],
    );
    if (existing.rowCount) continue;

    await pool.query(
      `INSERT INTO memberships (account_id, department_code, status, starts_at, ended_at)
       VALUES ($1, $2, $3,
         CASE WHEN $3 = 'pending' THEN NULL ELSE now() END,
         CASE WHEN $3 = 'ended' THEN now() ELSE NULL END)`,
      [id, acc.departmentCode, acc.membership],
    );
  }

  const counts = await pool.query(
    `SELECT (SELECT count(*) FROM departments) AS departments,
            (SELECT count(*) FROM accounts) AS accounts,
            (SELECT count(*) FROM memberships) AS memberships`,
  );
  console.log('seed complete', counts.rows[0]);
  console.log('demo logins: a1/a2/a3/b1/p1/alumni1/observer1 with pass-<username>');
  console.log('admin login uses ADMIN_PASSWORD');
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

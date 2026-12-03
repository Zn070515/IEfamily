import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

const root = resolve(process.cwd(), 'src');
const errors = [];

/**
 * Cross-context contracts a context may import without declaring a module
 * dependency. Everything else must stay inside its own context.
 */
const SHARED_CONTRACTS = new Set([
  'contexts/membership/access',
  'contexts/membership/auth/session.service',
  'contexts/membership/auth/password',
  'contexts/membership/auth/public.decorator',
  'contexts/membership/auth/current.decorator',
  'contexts/collaboration/projects/projects-access.service',
  'contexts/collaboration/projects/open-tasks.service',
  'contexts/social/connections/connections.service',
  'contexts/social/members/members.service',
  'contexts/collaboration/projects/project-search.service',
  'contexts/experience/games/games.service',
  'contexts/knowledge/heritage/heritage.service',
  'contexts/knowledge/memory/memory.service',
  'contexts/knowledge/search/knowledge-search.service',
]);

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (name.endsWith('.ts')) out.push(full);
  }
  return out;
}

function contextOf(rel) {
  const parts = rel.split('/');
  return parts[0] === 'contexts' && parts.length > 2 ? `contexts/${parts[1]}` : null;
}

const files = walk(root);

for (const file of files) {
  const rel = relative(root, file).split(sep).join('/');
  const text = readFileSync(file, 'utf8');
  const ctx = contextOf(rel);

  if (rel === 'app.module.ts') {
    if (!/controllers:\s*\[\s*AppController\s*\]/.test(text)) {
      errors.push(`${rel}: AppModule must only declare AppController`);
    }
    for (const m of text.matchAll(/from\s+['"](\.[^'"]+)['"]/g)) {
      const target = relative(root, resolve(file, '..', m[1])).split(sep).join('/');
      if (target === 'app.controller') continue;
      if (target === 'platform/zod.filter') continue;
      if (target === 'platform/db-error.filter') continue;
      if (target === 'contexts/membership/auth/auth.guard') continue;
      if (!/^contexts\/[^/]+\/[^/]+\.module$/.test(target)) {
        errors.push(`${rel}: AppModule may only import context modules (${target})`);
      }
    }
    continue;
  }

  if (rel === 'main.ts') continue;

  if (rel.endsWith('.controller.ts') && /from\s+['"]\.\.\/\.\.\/platform\/db['"]/.test(text)) {
    errors.push(`${rel}: controllers must go through a service, not the db pool`);
  }

  for (const match of text.matchAll(/from\s+['"](\.[^'"]+)['"]/g)) {
    const target = relative(root, resolve(file, '..', match[1])).split(sep).join('/');
    if (target.startsWith('..')) continue;
    const targetCtx = contextOf(target);

    if (rel.endsWith('.module.ts')) {
      if (ctx && targetCtx !== ctx) {
        const parts = target.split('/');
        const isContextModule =
          /^contexts\/[^/]+\/[^/]+\.module$/.test(target) &&
          parts[2] === `${parts[1]}.module`;
        if (!isContextModule) {
          errors.push(`${rel}: module imports outside its context (${target})`);
        }
      }
      continue;
    }

    if (rel.startsWith('platform/') && targetCtx) {
      errors.push(`${rel}: platform must not depend on a context (${target})`);
      continue;
    }

    if (!ctx) continue;
    if (targetCtx === ctx) continue;
    if (target.startsWith('platform/')) continue;

    const bare = target.replace(/\.ts$/, '');
    if (SHARED_CONTRACTS.has(bare)) continue;

    errors.push(`${rel}: cross-context import ${target} (use a context contract instead)`);
  }
}

/**
 * Table ownership. A context may write only its own tables; shared identity
 * tables are readable read-models for every context.
 */
const OWNERSHIP = {
  membership: ['accounts', 'memberships', 'account_openids', 'departments'],
  social: ['connections', 'member_cards', 'connection_slots'],
  collaboration: ['projects', 'project_participants', 'tasks', 'work_items'],
  composition: ['department_layouts', 'modules'],
  experience: ['game_rooms', 'game_players', 'game_answers'],
  discovery: ['anchors', 'anchor_links'],
  knowledge: [
    'assets',
    'asset_versions',
    'asset_files',
    'handover_packages',
    'memories',
    'memory_participants',
    'memory_contributions',
  ],
};
const SHARED_READ = new Set(['accounts', 'memberships', 'departments']);
const ALL_TABLES = new Set([
  ...Object.values(OWNERSHIP).flat(),
  'audit_log',
  'schema_migrations',
]);

for (const file of files) {
  const rel = relative(root, file).split(sep).join('/');
  const ctx = contextOf(rel);
  if (!ctx) continue;
  const contextName = ctx.split('/')[1];
  const owned = new Set(OWNERSHIP[contextName] || []);
  const text = readFileSync(file, 'utf8');

  for (const m of text.matchAll(/\b(INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+(?!SET\b)([a-z_]+)/gi)) {
    const table = m[2];
    if (!ALL_TABLES.has(table)) {
      errors.push(`${rel}: writes unregistered table ${table} (register ownership)`);
    } else if (!owned.has(table)) {
      errors.push(`${rel}: writes foreign table ${table} (owned by another context)`);
    }
  }
  for (const m of text.matchAll(/\b(?:FROM|JOIN)\s+([a-z_]+)/gi)) {
    const table = m[1];
    if (ALL_TABLES.has(table) && !owned.has(table) && !SHARED_READ.has(table)) {
      errors.push(`${rel}: reads foreign table ${table} (use a context contract)`);
    }
  }
}

const migrationDir = join(root, 'migrations');
const migrations = readdirSync(migrationDir)
  .filter((f) => f.endsWith('.sql'))
  .sort();
migrations.forEach((name, index) => {
  const expected = String(index + 1).padStart(3, '0');
  if (name.slice(0, 3) !== expected) {
    errors.push(`migrations: expected ${expected}xx, found ${name}`);
  }
});

if (errors.length) {
  console.error(`Boundary check failed with ${errors.length} issue(s):`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log(`Boundary check passed (${files.length} files, ${migrations.length} migrations).`);

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

const root = resolve(process.cwd(), 'src');
const errors = [];

const SHARED_TOP = new Set([
  'session-account',
  'db',
  'audit',
  'config',
  'access',
  'zod.filter',
  'app.controller',
]);
const SHARED_PATHS = new Set([
  'auth/session.service',
  'auth/password',
  'auth/public.decorator',
  'auth/current.decorator',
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

const files = walk(root);

for (const file of files) {
  const rel = relative(root, file).split(sep).join('/');
  const domain = rel.includes('/') ? rel.split('/')[0] : null;
  const text = readFileSync(file, 'utf8');

  if (rel === 'app.module.ts') {
    if (!/controllers:\s*\[\s*AppController\s*\]/.test(text)) {
      errors.push(`${rel}: AppModule must only declare AppController`);
    }
    continue;
  }
  if (rel === 'main.ts') continue;

  if (rel.endsWith('.controller.ts') && /from\s+['"]\.\.\/db['"]/.test(text)) {
    errors.push(`${rel}: controllers must go through a service, not the db pool`);
  }

  for (const match of text.matchAll(/from\s+['"](\.[^'"]+)['"]/g)) {
    const target = match[1];
    const resolved = resolve(file, '..', target);
    const targetRel = relative(root, resolved).split(sep).join('/');
    if (targetRel.startsWith('..')) continue;

    if (rel.endsWith('.module.ts')) {
      if (domain && !targetRel.startsWith(`${domain}/`)) {
        errors.push(`${rel}: feature module imports outside its domain (${targetRel})`);
      }
      continue;
    }

    if (!domain) continue;
    const targetDomain = targetRel.split('/')[0];
    if (targetDomain === domain) continue;

    const bare = targetRel.replace(/\.ts$/, '');
    const shared = (!bare.includes('/') && SHARED_TOP.has(bare)) || SHARED_PATHS.has(bare);
    if (!shared) {
      errors.push(`${rel}: cross-domain import ${targetRel} (declare a module contract instead)`);
    }
  }
}

const migrationDir = join(root, 'migrations');
const migrations = readdirSync(migrationDir)
  .filter((f) => f.endsWith('.sql'))
  .sort();
migrations.forEach((name, index) => {
  const prefix = name.slice(0, 3);
  const expected = String(index + 1).padStart(3, '0');
  if (prefix !== expected) {
    errors.push(`migrations: expected ${expected}xx, found ${name}`);
  }
});

if (errors.length) {
  console.error(`Boundary check failed with ${errors.length} issue(s):`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log(`Boundary check passed (${files.length} files, ${migrations.length} migrations).`);

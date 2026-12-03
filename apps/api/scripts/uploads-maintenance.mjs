/**
 * Storage maintenance for private uploads.
 *
 *   node scripts/uploads-maintenance.mjs --verify   # sha256 + size integrity
 *   node scripts/uploads-maintenance.mjs --prune    # delete unreferenced files > 24h
 *
 * Run inside the api container (or with DATABASE_URL and UPLOAD_DIR set).
 */
import { createHash } from 'node:crypto';
import { readdir, readFile, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import pg from 'pg';

const uploadDir = process.env.UPLOAD_DIR || `${process.cwd()}/data/uploads`;
const verify = process.argv.includes('--verify');
const prune = process.argv.includes('--prune');
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

async function verifyAll() {
  const r = await pool.query('SELECT id, storage_key, bytes, sha256 FROM asset_files');
  let bad = 0;
  for (const row of r.rows) {
    const path = join(uploadDir, row.storage_key);
    try {
      const info = await stat(path);
      const buffer = await readFile(path);
      const digest = createHash('sha256').update(buffer).digest('hex');
      if (info.size !== row.bytes || digest !== row.sha256) {
        bad += 1;
        console.log(`MISMATCH ${row.id} size=${info.size}/${row.bytes} sha=${digest === row.sha256}`);
      }
    } catch {
      bad += 1;
      console.log(`MISSING ${row.id} ${row.storage_key}`);
    }
  }
  console.log(`verify: ${r.rowCount} rows, ${bad} problem(s)`);
  return bad;
}

async function pruneAll() {
  const r = await pool.query('SELECT storage_key FROM asset_files');
  const known = new Set(r.rows.map((x) => x.storage_key));
  const entries = await readdir(uploadDir).catch(() => []);
  const cutoff = Date.now() - 24 * 3600 * 1000;
  let removed = 0;
  for (const name of entries) {
    if (name.startsWith('.tmp-') || known.has(name)) continue;
    const path = join(uploadDir, name);
    const info = await stat(path).catch(() => null);
    if (info && info.mtimeMs < cutoff) {
      await unlink(path).catch(() => {});
      removed += 1;
    }
  }
  console.log(`prune: ${entries.length} files, ${removed} unreferenced removed`);
}

try {
  let code = 0;
  if (verify) code = (await verifyAll()) ? 1 : 0;
  if (prune) await pruneAll();
  if (!verify && !prune) console.log('usage: --verify and/or --prune');
  process.exitCode = code;
} finally {
  await pool.end();
}

import { test, expect, beforeAll } from 'vitest';
import { resetAndSeed } from '../helpers';
import { pool } from '../../src/platform/db';

beforeAll(async () => {
  await resetAndSeed();
});

async function accounts() {
  const r = await pool.query(
    "SELECT id, username FROM accounts WHERE username IN ('a1','b1') ORDER BY username DESC",
  );
  return { a1Id: r.rows.find((x: any) => x.username === 'a1').id, b1Id: r.rows.find((x: any) => x.username === 'b1').id };
}

test('the database itself allows only one confirmed slot per connection', async () => {
  const { a1Id, b1Id } = await accounts();
  const conn = await pool.query(
    `INSERT INTO connections (from_id, to_id, topic, status)
     VALUES ($1, $2, 'schema slot', 'accepted') RETURNING id`,
    [a1Id, b1Id],
  );
  await pool.query(
    `INSERT INTO connection_slots (connection_id, proposed_by, starts_at, status)
     VALUES ($1, $2, now() + interval '1 day', 'confirmed')`,
    [conn.rows[0].id, a1Id],
  );
  await expect(
    pool.query(
      `INSERT INTO connection_slots (connection_id, proposed_by, starts_at, status)
       VALUES ($1, $2, now() + interval '2 days', 'confirmed')`,
      [conn.rows[0].id, b1Id],
    ),
  ).rejects.toMatchObject({ code: '23505' });

  await expect(
    pool.query(
      `INSERT INTO connection_slots (connection_id, proposed_by, starts_at, status)
       VALUES ($1, $2, now() + interval '3 days', 'bogus')`,
      [conn.rows[0].id, a1Id],
    ),
  ).rejects.toMatchObject({ code: '23514' });
});

test('duplicate pending invitations and self-invitations are rejected by the database', async () => {
  const { a1Id, b1Id } = await accounts();
  await pool.query(
    `INSERT INTO connections (from_id, to_id, topic, status)
     VALUES ($1, $2, 'invite once', 'invited')`,
    [a1Id, b1Id],
  );
  await expect(
    pool.query(
      `INSERT INTO connections (from_id, to_id, topic, status)
       VALUES ($1, $2, 'invite twice', 'invited')`,
      [a1Id, b1Id],
    ),
  ).rejects.toMatchObject({ code: '23505' });

  await expect(
    pool.query(
      `INSERT INTO connections (from_id, to_id, topic, status)
       VALUES ($1, $1, 'self', 'invited')`,
      [a1Id],
    ),
  ).rejects.toMatchObject({ code: '23514' });
});

test('anchor links cannot mix an internal reference with an external url', async () => {
  const { a1Id } = await accounts();
  const anchor = await pool.query(
    'INSERT INTO anchors (title, created_by) VALUES ($1, $2) RETURNING id',
    ['schema anchor', a1Id],
  );
  await expect(
    pool.query(
      `INSERT INTO anchor_links (anchor_id, kind, ref_id, url, label, created_by)
       VALUES ($1, 'project', gen_random_uuid(), 'https://example.com', 'mixed', $2)`,
      [anchor.rows[0].id, a1Id],
    ),
  ).rejects.toMatchObject({ code: '23514' });
});

test('file metadata constraints and the version pairing invariant', async () => {
  const { a1Id } = await accounts();
  const project = await pool.query(
    `INSERT INTO projects (title, description, mode, created_by)
     VALUES ('schema file', '', 'public', $1) RETURNING id`,
    [a1Id],
  );
  const asset = await pool.query(
    'INSERT INTO assets (project_id, title, created_by) VALUES ($1, $2, $3) RETURNING id',
    [project.rows[0].id, 'schema asset', a1Id],
  );
  await pool.query(
    `INSERT INTO asset_versions (asset_id, version, kind, content, note, created_by)
     VALUES ($1, 1, 'file', 'x.txt', '', $2)`,
    [asset.rows[0].id, a1Id],
  );
  await pool.query(
    `INSERT INTO asset_files
       (asset_id, version, original_name, mime, bytes, storage_key, sha256, created_by)
     VALUES ($1, 1, 'x.txt', 'text/plain', 5, gen_random_uuid()::text, repeat('a', 64), $2)`,
    [asset.rows[0].id, a1Id],
  );

  const unpairedVersions = await pool.query(
    `SELECT count(*)::int AS n FROM asset_versions v
      WHERE v.kind = 'file'
        AND NOT EXISTS (
          SELECT 1 FROM asset_files f
           WHERE f.asset_id = v.asset_id AND f.version = v.version
        )`,
  );
  expect(unpairedVersions.rows[0].n).toBe(0);

  await pool.query('DELETE FROM asset_versions WHERE asset_id = $1 AND version = 1', [
    asset.rows[0].id,
  ]);
  const orphanFiles = await pool.query(
    `SELECT count(*)::int AS n FROM asset_files f
      WHERE NOT EXISTS (
        SELECT 1 FROM asset_versions v
         WHERE v.asset_id = f.asset_id AND v.version = f.version AND v.kind = 'file'
      )`,
  );
  expect(orphanFiles.rows[0].n).toBe(1);

  await expect(
    pool.query(
      `INSERT INTO asset_files
         (asset_id, version, original_name, mime, bytes, storage_key, sha256, created_by)
       VALUES ($1, 2, 'zero.txt', 'text/plain', 0, gen_random_uuid()::text, repeat('b', 64), $2)`,
      [asset.rows[0].id, a1Id],
    ),
  ).rejects.toMatchObject({ code: '23514' });

  await expect(
    pool.query(
      `INSERT INTO asset_files
         (asset_id, version, original_name, mime, bytes, storage_key, sha256, created_by)
       VALUES ($1, 3, $2, 'text/plain', 1, gen_random_uuid()::text, repeat('c', 64), $3)`,
      [asset.rows[0].id, 'n'.repeat(201), a1Id],
    ),
  ).rejects.toMatchObject({ code: '23514' });
});

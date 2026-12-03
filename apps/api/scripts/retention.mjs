/**
 * Data retention for the preview/operations database.
 *
 *   AUDIT_RETENTION_DAYS=365 GAME_RETENTION_DAYS=30 PENDING_RETENTION_DAYS=90 \
 *     node scripts/retention.mjs
 *
 * DRY_RUN=1 reports what would be removed without deleting anything.
 * Game rooms have no cascading foreign keys, so answers and players are
 * removed explicitly before the room row.
 */
import pg from 'pg';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const dryRun = process.env.DRY_RUN === '1';
const auditDays = Number(process.env.AUDIT_RETENTION_DAYS || 365);
const gameDays = Number(process.env.GAME_RETENTION_DAYS || 30);
const pendingDays = Number(process.env.PENDING_RETENTION_DAYS || 90);

async function cutoff(days) {
  const r = await pool.query(`SELECT now() - ($1 || ' days')::interval AS at`, [days]);
  return r.rows[0].at;
}

async function pruneAudit() {
  const at = await cutoff(auditDays);
  if (dryRun) {
    const r = await pool.query('SELECT count(*)::int AS n FROM audit_log WHERE created_at < $1', [at]);
    return r.rows[0].n;
  }
  let removed = 0;
  // Batch the delete so a first-ever retention run does not hold a long lock.
  for (;;) {
    const r = await pool.query(
      `DELETE FROM audit_log
        WHERE id IN (
          SELECT id FROM audit_log WHERE created_at < $1 ORDER BY id LIMIT 5000
        )`,
      [at],
    );
    removed += r.rowCount;
    if (r.rowCount < 5000) break;
  }
  return removed;
}

const GAME_CLEANUP_FILTER = `
  ((status = 'finished' AND COALESCE(finished_at, created_at) < $1)
   OR (status = 'waiting' AND created_at < $1))
  AND NOT EXISTS (
    SELECT 1 FROM memories m
     WHERE m.source_type = 'game_room' AND m.source_id = game_rooms.id
  )`;

async function pruneGames() {
  const at = await cutoff(gameDays);
  if (dryRun) {
    const r = await pool.query(
      `SELECT count(*)::int AS n FROM game_rooms WHERE ${GAME_CLEANUP_FILTER}`,
      [at],
    );
    return r.rows[0].n;
  }

  let removed = 0;
  for (;;) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // Lock selected rooms inside the transaction and re-check the lifecycle
      // predicate. A room that starts playing or gains a memory between
      // selection and deletion is not removed.
      const rooms = await client.query(
        `SELECT id FROM game_rooms
          WHERE ${GAME_CLEANUP_FILTER}
          ORDER BY id
          LIMIT 200
          FOR UPDATE SKIP LOCKED`,
        [at],
      );
      if (rooms.rowCount === 0) {
        await client.query('ROLLBACK');
        client.release();
        break;
      }
      const ids = rooms.rows.map((x) => x.id);
      await client.query('DELETE FROM game_answers WHERE room_id = ANY($1::uuid[])', [ids]);
      await client.query('DELETE FROM game_players WHERE room_id = ANY($1::uuid[])', [ids]);
      const r = await client.query(
        `DELETE FROM game_rooms
          WHERE id = ANY($2::uuid[])
            AND ${GAME_CLEANUP_FILTER}`,
        [at, ids],
      );
      await client.query('COMMIT');
      removed += r.rowCount;
      if (rooms.rowCount < 200) {
        client.release();
        break;
      }
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      client.release();
      throw e;
    }
    client.release();
  }
  return removed;
}

async function prunePending() {
  const at = await cutoff(pendingDays);
  const r = await pool.query(
    `SELECT m.account_id, a.display_name
       FROM memberships m JOIN accounts a ON a.id = m.account_id
      WHERE m.status = 'pending' AND m.created_at < $1
      LIMIT 200`,
    [at],
  );
  if (dryRun) return r.rowCount;

  let removed = 0;
  let skipped = 0;
  for (const row of r.rows) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `DELETE FROM memberships WHERE account_id = $1 AND status = 'pending'`,
        [row.account_id],
      );
      await client.query('DELETE FROM member_cards WHERE account_id = $1', [row.account_id]);
      await client.query('DELETE FROM account_openids WHERE account_id = $1', [row.account_id]);
      await client.query('DELETE FROM accounts WHERE id = $1', [row.account_id]);
      await client.query('COMMIT');
      removed += 1;
    } catch {
      // The account already has business history (audit rows, bindings, ...).
      // Roll the whole thing back: deleting only the pending membership would
      // reserve the username while leaving an account that can never sign in
      // or re-register. Keep it for manual review instead.
      await client.query('ROLLBACK').catch(() => {});
      skipped += 1;
    } finally {
      client.release();
    }
  }
  if (skipped > 0) console.log(`retention: ${skipped} pending account(s) kept for manual review`);
  return removed;
}

try {
  const audit = await pruneAudit();
  const games = await pruneGames();
  const pending = await prunePending();
  console.log(
    `${dryRun ? 'DRY RUN ' : ''}retention: audit=${audit} games=${games} pending=${pending}`,
  );
} finally {
  await pool.end();
}

/**
 * Rotate the leaked roster initial password for every member still using it.
 *
 *   ROTATE_OLD_PASSWORD=... ROTATE_NEW_PASSWORD=... node scripts/rotate-initial-password.mjs
 *   DRY_RUN=1 ... node scripts/rotate-initial-password.mjs
 *
 * Bumps token_version so existing sessions (including WebSockets) are revoked.
 * Prints only counts, never account names or hashes.
 */
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import pg from 'pg';

const oldPassword = process.env.ROTATE_OLD_PASSWORD;
const newPassword = process.env.ROTATE_NEW_PASSWORD;
if (!oldPassword || !newPassword) {
  console.error('set ROTATE_OLD_PASSWORD and ROTATE_NEW_PASSWORD');
  process.exit(1);
}
if (newPassword.length < 10) {
  console.error('ROTATE_NEW_PASSWORD must be at least 10 characters');
  process.exit(1);
}

function verify(password, stored) {
  const [scheme, saltHex, hashHex] = String(stored).split('$');
  if (scheme !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return timingSafeEqual(expected, actual);
}

function hash(password) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString('hex')}$${scryptSync(password, salt, 64).toString('hex')}`;
}

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const dryRun = process.env.DRY_RUN === '1';

try {
  const r = await pool.query(
    "SELECT id, password_hash FROM accounts WHERE kind = 'member'",
  );
  const targets = r.rows.filter((row) => verify(oldPassword, row.password_hash));
  console.log(`accounts still using the old password: ${targets.length}`);
  if (dryRun || targets.length === 0) process.exitCode = 0;
  else {
    let rotated = 0;
    let skipped = 0;
    for (const row of targets) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        // Each account gets its own salt, and the conditional update refuses
        // to overwrite a password the member changed after our initial read.
        const u = await client.query(
          `UPDATE accounts
              SET password_hash = $3, token_version = token_version + 1
            WHERE id = $1 AND password_hash = $2
            RETURNING id`,
          [row.id, row.password_hash, hash(newPassword)],
        );
        if (u.rowCount === 0) {
          await client.query('ROLLBACK');
          skipped += 1;
          continue;
        }
        await client.query(
          `INSERT INTO audit_log (actor_id, action, target_type, target_id, detail)
           VALUES ($1::uuid, 'PASSWORD_ROTATED', 'account', $1::text, '{}'::jsonb)`,
          [row.id],
        );
        await client.query('COMMIT');
        rotated += 1;
      } catch (e) {
        await client.query('ROLLBACK').catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    }
    console.log(`rotated: ${rotated}, skipped (changed during run): ${skipped}`);
  }
} finally {
  await pool.end();
}

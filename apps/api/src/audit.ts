import { pool } from './db';

export async function writeAudit(
  actorId: string | null,
  action: string,
  targetType: string,
  targetId: string,
  detail: object = {},
) {
  await pool.query(
    `INSERT INTO audit_log (actor_id, action, target_type, target_id, detail)
     VALUES ($1, $2, $3, $4, $5)`,
    [actorId, action, targetType, targetId, JSON.stringify(detail)],
  );
}

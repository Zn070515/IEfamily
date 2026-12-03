import { pool } from './db';

type Queryable = {
  query: (text: string, values?: any[]) => Promise<any>;
};

export async function writeAudit(
  actorId: string | null,
  action: string,
  targetType: string,
  targetId: string,
  detail: object = {},
  client: Queryable = pool,
) {
  await client.query(
    `INSERT INTO audit_log (actor_id, action, target_type, target_id, detail)
     VALUES ($1, $2, $3, $4, $5)`,
    [actorId, action, targetType, targetId, JSON.stringify(detail)],
  );
}

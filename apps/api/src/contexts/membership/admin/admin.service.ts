import { ForbiddenException, Injectable } from '@nestjs/common';
import { pool } from '../../../platform/db';
import { writeAudit } from '../../../platform/audit';
import type { SessionAccount } from '../../../platform/session-account';

@Injectable()
export class AdminService {
  async listMembers(
    actor: SessionAccount,
    page: { limit: number; offset: number } = { limit: 200, offset: 0 },
  ) {
    if (actor.kind !== 'admin') throw new ForbiddenException('admin only');

    const r = await pool.query(
      `SELECT DISTINCT ON (a.id)
              a.id, a.username, a.display_name, a.kind, a.department_code,
              d.name AS department_name,
              m.status, m.starts_at, m.ends_at
         FROM accounts a
         LEFT JOIN memberships m ON m.account_id = a.id
         LEFT JOIN departments d ON d.code = COALESCE(m.department_code, a.department_code)
        ORDER BY a.id, m.created_at DESC
        LIMIT $1 OFFSET $2`,
      [page.limit, page.offset],
    );

    return r.rows
      .map((x) => ({
        id: x.id,
        username: x.username,
        displayName: x.display_name,
        kind: x.kind,
        departmentCode: x.department_code,
        departmentName: x.department_name,
        status:
          x.status === 'active' && x.ends_at && new Date(x.ends_at).getTime() <= Date.now()
            ? 'ended'
            : x.status,
        startsAt: x.starts_at,
        endsAt: x.ends_at,
      }))
      .sort(
        (a, b) =>
          String(a.departmentName || '').localeCompare(String(b.departmentName || '')) ||
          String(a.username).localeCompare(String(b.username)),
      );
  }

  async setEndDate(actor: SessionAccount, accountId: string, endsAt: string) {
    if (actor.kind !== 'admin') throw new ForbiddenException('admin only');

    const alreadyPast = new Date(endsAt).getTime() <= Date.now();
    const r = await pool.query(
      alreadyPast
        ? `UPDATE memberships SET ends_at = $2, status = 'ended', ended_at = now()
            WHERE account_id = $1 AND status = 'active'
            RETURNING id, account_id, department_code, ends_at, status`
        : `UPDATE memberships SET ends_at = $2
            WHERE account_id = $1 AND status = 'active'
            RETURNING id, account_id, department_code, ends_at, status`,
      [accountId, endsAt],
    );
    if (r.rowCount === 0) throw new ForbiddenException('no active membership');

    await writeAudit(actor.id, 'MEMBERSHIP_END_DATE_SET', 'membership', r.rows[0].id, {
      endsAt,
    });
    return r.rows[0];
  }
}

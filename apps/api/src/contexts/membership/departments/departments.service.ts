import { ForbiddenException, Injectable } from '@nestjs/common';
import { pool } from '../../../platform/db';
import { activeDepartmentScope, readContext } from '../access';
import type { SessionAccount } from '../../../platform/session-account';

@Injectable()
export class DepartmentsService {
  async list() {
    const r = await pool.query(
      `SELECT code, name, board, kind FROM departments
        ORDER BY board, kind DESC, code`,
    );
    return r.rows;
  }

  async members(
    actor: SessionAccount,
    code: string,
    page: { limit: number; offset: number } = { limit: 100, offset: 0 },
  ) {
    if (actor.kind === 'observer') {
      throw new ForbiddenException('observers cannot browse the member directory');
    }
    const { active } = await readContext(actor);
    const scope = await activeDepartmentScope(actor.id);
    const sameDept = Boolean(
      active && (scope.departmentCode === code || scope.presidium),
    );

    const r = await pool.query(
      `SELECT a.id, a.display_name, a.username, a.title
         FROM accounts a
         JOIN memberships m ON m.account_id = a.id
        WHERE m.department_code = $1 AND m.status = 'active'
          AND (m.ends_at IS NULL OR m.ends_at > now())
        ORDER BY a.display_name
        LIMIT $2 OFFSET $3`,
      [code, page.limit, page.offset],
    );

    return r.rows.map((x) => ({
      id: x.id,
      displayName: x.display_name,
      title: x.title,
      username: sameDept ? x.username : undefined,
    }));
  }
}

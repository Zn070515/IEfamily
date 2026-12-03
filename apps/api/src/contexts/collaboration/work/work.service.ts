import { ForbiddenException, Injectable } from '@nestjs/common';
import { pool } from '../../../platform/db';
import { SessionAccount } from '../../../platform/session-account';
import { writeAudit } from '../../../platform/audit';
import { activeDepartmentScope, readContext } from '../../membership/access';

@Injectable()
export class WorkService {
  async list(
    actor: SessionAccount,
    departmentCode: string,
    page: { limit: number; offset: number },
  ) {
    const { active } = await readContext(actor);
    const scope = await activeDepartmentScope(actor.id);
    const canReadInternal =
      active && (scope.departmentCode === departmentCode || scope.presidium);
    const readOnly = !canReadInternal;

    const r = await pool.query(
      `SELECT id, department_code, title, visibility, created_by, created_at
         FROM work_items
        WHERE department_code = $1 AND ($2 OR visibility = 'normal')
        ORDER BY created_at, id
        LIMIT $3 OFFSET $4`,
      [departmentCode, canReadInternal, page.limit, page.offset],
    );
    const total = await pool.query(
      `SELECT count(*)::int AS n FROM work_items
        WHERE department_code = $1 AND ($2 OR visibility = 'normal')`,
      [departmentCode, canReadInternal],
    );

    return {
      readOnly,
      total: total.rows[0].n,
      items: r.rows.map((x) => ({
        id: x.id,
        departmentCode: x.department_code,
        title: x.title,
        visibility: x.visibility,
        createdBy: x.created_by,
        createdAt: x.created_at,
      })),
    };
  }

  async create(
    actor: SessionAccount,
    departmentCode: string,
    input: { title: string; visibility: 'normal' | 'internal' },
  ) {
    const scope = await activeDepartmentScope(actor.id);
    if (!scope.active) throw new ForbiddenException('not an active member');
    if (scope.departmentCode !== departmentCode && !scope.presidium) {
      throw new ForbiddenException('cross-department write is not allowed');
    }

    const r = await pool.query(
      `INSERT INTO work_items (department_code, title, visibility, created_by)
       VALUES ($1, $2, $3, $4)
       RETURNING id, department_code, title, visibility, created_by, created_at`,
      [departmentCode, input.title, input.visibility, actor.id],
    );
    await writeAudit(actor.id, 'WORK_ITEM_CREATED', 'work_item', r.rows[0].id, {
      departmentCode,
      visibility: input.visibility,
    });
    return r.rows[0];
  }
}

import { ForbiddenException, Injectable } from '@nestjs/common';
import { pool } from '../db';
import { SessionAccount } from '../accounts/accounts.service';
import { writeAudit } from '../audit';

type MembershipRow = {
  department_code: string;
  status: 'pending' | 'active' | 'ended';
  ends_at: Date | null;
};

async function latestMembership(accountId: string): Promise<MembershipRow | null> {
  const r = await pool.query(
    `SELECT department_code, status, ends_at FROM memberships
      WHERE account_id = $1 ORDER BY created_at DESC LIMIT 1`,
    [accountId],
  );
  return (r.rows[0] as MembershipRow) || null;
}

function isActive(m: MembershipRow | null): boolean {
  if (!m || m.status !== 'active') return false;
  if (m.ends_at && new Date(m.ends_at).getTime() <= Date.now()) return false;
  return true;
}

@Injectable()
export class WorkService {
  async list(actor: SessionAccount, departmentCode: string) {
    const m = await latestMembership(actor.id);
    const active = isActive(m);

    if (!m && actor.kind !== 'observer') {
      throw new ForbiddenException('not a verified member');
    }
    if (m && m.status === 'pending' && actor.kind !== 'observer') {
      throw new ForbiddenException('membership is pending');
    }

    const canReadInternal = active && m?.department_code === departmentCode;
    const readOnly = !canReadInternal;

    const r = await pool.query(
      `SELECT id, department_code, title, visibility, created_by, created_at
         FROM work_items
        WHERE department_code = $1 AND ($2 OR visibility = 'normal')
        ORDER BY created_at`,
      [departmentCode, canReadInternal],
    );

    return {
      readOnly,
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
    const m = await latestMembership(actor.id);
    if (!isActive(m)) throw new ForbiddenException('not an active member');
    if (m?.department_code !== departmentCode) {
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

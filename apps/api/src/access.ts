import { ForbiddenException } from '@nestjs/common';
import { pool } from './db';
import type { SessionAccount } from './accounts/accounts.service';

export type MembershipRow = {
  department_code: string;
  status: 'pending' | 'active' | 'ended';
  ends_at: Date | null;
};

export async function latestMembership(accountId: string): Promise<MembershipRow | null> {
  const r = await pool.query(
    `SELECT department_code, status, ends_at FROM memberships
      WHERE account_id = $1 ORDER BY created_at DESC LIMIT 1`,
    [accountId],
  );
  return (r.rows[0] as MembershipRow) || null;
}

export function isActive(m: MembershipRow | null): boolean {
  if (!m || m.status !== 'active') return false;
  if (m.ends_at && new Date(m.ends_at).getTime() <= Date.now()) return false;
  return true;
}

/** Rejects pending members and accounts with no membership (observers excepted). */
export async function readContext(actor: SessionAccount) {
  const membership = await latestMembership(actor.id);
  if (!membership && actor.kind !== 'observer') {
    throw new ForbiddenException('not a verified member');
  }
  if (membership && membership.status === 'pending' && actor.kind !== 'observer') {
    throw new ForbiddenException('membership is pending');
  }
  return { membership, active: isActive(membership) };
}

/** Active member of the given department, else 403. */
export async function requireDepartmentMember(actor: SessionAccount, departmentCode: string) {
  const membership = await latestMembership(actor.id);
  if (!isActive(membership)) throw new ForbiddenException('not an active member');
  if (membership?.department_code !== departmentCode) {
    throw new ForbiddenException('cross-department write is not allowed');
  }
  return membership as MembershipRow;
}

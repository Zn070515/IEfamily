import { ForbiddenException } from '@nestjs/common';
import { pool } from '../../platform/db';
import type { SessionAccount } from '../../platform/session-account';

export type MembershipRow = {
  department_code: string;
  status: 'pending' | 'active' | 'ended';
  ends_at: Date | null;
};

export async function latestMembership(accountId: string): Promise<MembershipRow | null> {
  // Prefer a currently-active row over a newer ended one, so a completed
  // transfer does not hide an older still-valid membership.
  const r = await pool.query(
    `SELECT department_code, status, ends_at FROM memberships
      WHERE account_id = $1
      ORDER BY (status = 'active') DESC, created_at DESC
      LIMIT 1`,
    [accountId],
  );
  return (r.rows[0] as MembershipRow) || null;
}

export function isActive(m: MembershipRow | null): boolean {
  if (!m || m.status !== 'active') return false;
  if (m.ends_at && new Date(m.ends_at).getTime() <= Date.now()) return false;
  return true;
}

/**
 * Single source of truth for member state. A row stored as `active` whose end
 * date has passed is effectively `ended`, regardless of whether a background
 * job has flipped the stored status.
 */
export function effectiveStatus(
  m: MembershipRow | null,
): 'pending' | 'active' | 'ended' | null {
  if (!m) return null;
  if (m.status === 'active' && m.ends_at && new Date(m.ends_at).getTime() <= Date.now()) {
    return 'ended';
  }
  return m.status;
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
export async function requireDepartmentMember(
  actor: SessionAccount,
  departmentCode: string,
  options: { allowPresidium?: boolean } = {},
) {
  const membership = await latestMembership(actor.id);
  if (!isActive(membership)) throw new ForbiddenException('not an active member');
  const sameDepartment = membership?.department_code === departmentCode;
  const presidium =
    options.allowPresidium && membership?.department_code === PRESIDIUM_CODE;
  if (!sameDepartment && !presidium) {
    throw new ForbiddenException('cross-department write is not allowed');
  }
  return membership as MembershipRow;
}

/** Presidium members act with the same rights as a current department member. */
export const PRESIDIUM_CODE = 'presidium';

export async function activeDepartmentScope(accountId: string) {
  const membership = await latestMembership(accountId);
  const active = isActive(membership);
  return {
    active,
    departmentCode: active ? membership?.department_code || null : null,
    presidium: active && membership?.department_code === PRESIDIUM_CODE,
  };
}

/** Work side: current membership required. */
export async function requireActiveMember(actor: SessionAccount) {
  const membership = await latestMembership(actor.id);
  if (!isActive(membership)) throw new ForbiddenException('not an active member');
  return membership as MembershipRow;
}

/** Culture side: current and alumni members both participate; pending members do not. */
export function isCulturalMember(m: MembershipRow | null): boolean {
  return Boolean(m && (m.status === 'active' || m.status === 'ended'));
}

export async function requireCulturalMember(actor: SessionAccount) {
  await readContext(actor);
  const membership = await latestMembership(actor.id);
  if (!isCulturalMember(membership)) throw new ForbiddenException('not a verified member');
  return membership as MembershipRow;
}

import {
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { pool, withTx } from '../../../platform/db';
import { config } from '../../../platform/config';
import { allowWithin } from '../../../platform/rate-limit';
import { hashPassword } from '../auth/password';
import { writeAudit } from '../../../platform/audit';
import type { SessionAccount } from '../../../platform/session-account';
import { activeDepartmentScope } from '../access';

@Injectable()
export class AccountsService {
  async register(
    input: {
      username: string;
      displayName: string;
      departmentCode: string;
      password: string;
    },
    ip = '',
  ) {
    if (!allowWithin(`register:${ip}`, config.registerPerHour, 60 * 60 * 1000)) {
      throw new HttpException('too many registrations', 429);
    }
    const dept = await pool.query('SELECT kind FROM departments WHERE code = $1', [
      input.departmentCode,
    ]);
    if (dept.rowCount === 0) throw new NotFoundException('department not found');
    // Units (presidium) are staffed by the organization, never by public
    // self-registration; otherwise a presidium member could verify a second
    // account into the unit and multiply cross-department rights.
    if (dept.rows[0].kind !== 'department') {
      throw new ForbiddenException('registration is only open to departments');
    }

    return withTx(async (c) => {
      const taken = await c.query('SELECT 1 FROM accounts WHERE username = $1', [input.username]);
      if (taken.rowCount) throw new ConflictException('username taken');

      const acc = await c.query(
        `INSERT INTO accounts (display_name, username, password_hash, kind, department_code)
         VALUES ($1, $2, $3, 'member', $4) RETURNING id`,
        [
          input.displayName,
          input.username,
          hashPassword(input.password),
          input.departmentCode,
        ],
      );
      await c.query(
        `INSERT INTO memberships (account_id, department_code, status)
         VALUES ($1, $2, 'pending')`,
        [acc.rows[0].id, input.departmentCode],
      );
      return { accountId: acc.rows[0].id, status: 'pending' };
    });
  }

  async listPending(actor: SessionAccount, departmentCode: string) {
    const scope = await activeDepartmentScope(actor.id);
    if (!scope.active) throw new ForbiddenException('not an active member');
    if (scope.departmentCode !== departmentCode && !scope.presidium) {
      throw new ForbiddenException('cross-department access is not allowed');
    }

    const r = await pool.query(
      `SELECT a.id, a.username, a.display_name, m.created_at
         FROM accounts a JOIN memberships m ON m.account_id = a.id
        WHERE m.department_code = $1 AND m.status = 'pending'
        ORDER BY m.created_at`,
      [departmentCode],
    );
    return r.rows.map((x) => ({
      id: x.id,
      username: x.username,
      displayName: x.display_name,
      requestedAt: x.created_at,
    }));
  }

  async verify(actor: SessionAccount, targetAccountId: string) {
    const verifier = await activeDepartmentScope(actor.id);
    if (!verifier.active) throw new ForbiddenException('not an active member');

    const target = await pool.query(
      `SELECT m.id AS membership_id, m.department_code, m.status, d.kind
         FROM memberships m JOIN departments d ON d.code = m.department_code
        WHERE m.account_id = $1
        ORDER BY m.created_at DESC
        LIMIT 1`,
      [targetAccountId],
    );
    if (target.rowCount === 0) throw new NotFoundException('account not found');

    const row = target.rows[0];
    if (row.kind !== 'department') {
      throw new ForbiddenException('unit membership is managed by the administrator');
    }
    if (verifier.departmentCode !== row.department_code && !verifier.presidium) {
      throw new ForbiddenException('cross-department verification is not allowed');
    }
    if (row.status === 'active') throw new ConflictException('already active');
    if (row.status === 'ended') throw new ConflictException('membership ended');

    try {
      const updated = await pool.query(
        `UPDATE memberships
            SET status = 'active', verified_by = $2, starts_at = now()
          WHERE id = $1 AND status = 'pending'
          RETURNING id, account_id, department_code, status`,
        [row.membership_id, actor.id],
      );
      if (updated.rowCount === 0) {
        throw new ConflictException('membership changed concurrently');
      }
      await writeAudit(actor.id, 'MEMBERSHIP_VERIFIED', 'membership', row.membership_id);
      return updated.rows[0];
    } catch (e: any) {
      if (e?.code === '23505') throw new ConflictException('duplicate active membership');
      throw e;
    }
  }
}

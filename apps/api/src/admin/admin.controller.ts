import { Body, Controller, ForbiddenException, Get, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import { Current } from '../auth/current.decorator';
import { SessionAccount } from '../accounts/accounts.service';
import { pool } from '../db';
import { writeAudit } from '../audit';

const EndDateBody = z.object({ endsAt: z.string().datetime() });

@Controller('admin')
export class AdminController {
  @Get('members')
  async listMembers(@Current() actor: SessionAccount) {
    if (actor.kind !== 'admin') throw new ForbiddenException('admin only');

    const r = await pool.query(
      `SELECT DISTINCT ON (a.id)
              a.id, a.username, a.display_name, a.kind, a.department_code,
              d.name AS department_name,
              m.status, m.starts_at, m.ends_at
         FROM accounts a
         LEFT JOIN memberships m ON m.account_id = a.id
         LEFT JOIN departments d ON d.code = COALESCE(m.department_code, a.department_code)
        ORDER BY a.id, m.created_at DESC`,
    );

    return r.rows
      .map((x) => ({
        id: x.id,
        username: x.username,
        displayName: x.display_name,
        kind: x.kind,
        departmentCode: x.department_code,
        departmentName: x.department_name,
        status: x.status,
        startsAt: x.starts_at,
        endsAt: x.ends_at,
      }))
      .sort(
        (a, b) =>
          String(a.departmentName || '').localeCompare(String(b.departmentName || '')) ||
          String(a.username).localeCompare(String(b.username)),
      );
  }

  @Post('members/:id/end-date')
  async setEndDate(
    @Current() actor: SessionAccount,
    @Param('id') accountId: string,
    @Body() body: unknown,
  ) {
    if (actor.kind !== 'admin') throw new ForbiddenException('admin only');
    const parsed = EndDateBody.parse(body);

    const r = await pool.query(
      `UPDATE memberships SET ends_at = $2
        WHERE account_id = $1 AND status = 'active'
        RETURNING id, account_id, department_code, ends_at`,
      [accountId, parsed.endsAt],
    );
    if (r.rowCount === 0) throw new ForbiddenException('no active membership');

    await writeAudit(actor.id, 'MEMBERSHIP_END_DATE_SET', 'membership', r.rows[0].id, {
      endsAt: parsed.endsAt,
    });
    return r.rows[0];
  }
}

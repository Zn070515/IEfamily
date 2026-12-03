import { Body, Controller, ForbiddenException, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import { Current } from '../auth/current.decorator';
import { SessionAccount } from '../accounts/accounts.service';
import { pool } from '../db';
import { writeAudit } from '../audit';

const EndDateBody = z.object({ endsAt: z.string().datetime() });

@Controller('admin')
export class AdminController {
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

import { Controller, ForbiddenException, Get, Query } from '@nestjs/common';
import { pool } from '../db';
import { Current } from '../auth/current.decorator';
import { SessionAccount } from '../accounts/accounts.service';
import { readContext } from '../access';

@Controller('members')
export class MembersController {
  @Get()
  async search(@Current() actor: SessionAccount, @Query('q') q?: string) {
    await readContext(actor);
    if (actor.kind === 'observer') throw new ForbiddenException('observers cannot browse members');

    const term = (q || '').trim();
    const r = await pool.query(
      `SELECT a.id, a.display_name, a.username, a.title, d.name AS department_name
         FROM accounts a
         JOIN memberships m ON m.account_id = a.id
         LEFT JOIN departments d ON d.code = m.department_code
        WHERE m.status = 'active' AND (m.ends_at IS NULL OR m.ends_at > now())
          AND ($1 = '' OR a.display_name ILIKE '%' || $1 || '%' OR a.username ILIKE '%' || $1 || '%')
        ORDER BY d.name, a.display_name
        LIMIT 20`,
      [term],
    );
    return r.rows.map((x) => ({
      id: x.id,
      displayName: x.display_name,
      title: x.title,
      departmentName: x.department_name,
    }));
  }
}

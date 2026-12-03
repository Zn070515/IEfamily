import { Controller, Get, Param } from '@nestjs/common';
import { pool } from '../db';
import { Public } from '../auth/public.decorator';
import { Current } from '../auth/current.decorator';
import { SessionAccount } from '../accounts/accounts.service';
import { readContext } from '../access';

@Controller('departments')
export class DepartmentsController {
  @Public()
  @Get()
  async list() {
    const r = await pool.query(
      `SELECT code, name, board, kind FROM departments
        ORDER BY board, kind DESC, code`,
    );
    return r.rows;
  }

  @Get(':code/members')
  async members(@Current() actor: SessionAccount, @Param('code') code: string) {
    const { membership, active } = await readContext(actor);
    const sameDept = Boolean(active && membership?.department_code === code);

    const r = await pool.query(
      `SELECT a.id, a.display_name, a.username, a.title
         FROM accounts a
         JOIN memberships m ON m.account_id = a.id
        WHERE m.department_code = $1 AND m.status = 'active'
          AND (m.ends_at IS NULL OR m.ends_at > now())
        ORDER BY a.display_name`,
      [code],
    );

    return r.rows.map((x) => ({
      id: x.id,
      displayName: x.display_name,
      title: x.title,
      username: sameDept ? x.username : undefined,
    }));
  }
}

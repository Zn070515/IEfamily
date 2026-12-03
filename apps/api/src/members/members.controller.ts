import { Controller, ForbiddenException, Get, NotFoundException, Param, Query } from '@nestjs/common';
import { pool } from '../db';
import { Current } from '../auth/current.decorator';
import { SessionAccount } from '../accounts/accounts.service';
import { readContext } from '../access';

@Controller('members')
export class MembersController {
  @Get(':id')
  async detail(@Current() actor: SessionAccount, @Param('id') id: string) {
    await readContext(actor);
    if (actor.kind === 'observer') throw new ForbiddenException('observers cannot browse members');

    const r = await pool.query(
      `SELECT a.id, a.display_name, a.title, d.name AS department_name,
              c.headline, c.skills, c.bio, c.updated_at
         FROM accounts a
         JOIN memberships m ON m.account_id = a.id
         LEFT JOIN departments d ON d.code = m.department_code
         LEFT JOIN member_cards c ON c.account_id = a.id
        WHERE a.id = $1 AND m.status = 'active'
          AND (m.ends_at IS NULL OR m.ends_at > now())`,
      [id],
    );
    if (r.rowCount === 0) throw new NotFoundException('member not found');
    const x = r.rows[0];
    return {
      id: x.id,
      displayName: x.display_name,
      title: x.title,
      departmentName: x.department_name,
      headline: x.headline || '',
      skills: x.skills || [],
      bio: x.bio || '',
      updatedAt: x.updated_at,
    };
  }

  @Get()
  async search(@Current() actor: SessionAccount, @Query('q') q?: string) {
    await readContext(actor);
    if (actor.kind === 'observer') throw new ForbiddenException('observers cannot browse members');

    const term = (q || '').trim();
    const r = await pool.query(
      `SELECT a.id, a.display_name, a.username, a.title, d.name AS department_name,
              c.headline, c.skills
         FROM accounts a
         JOIN memberships m ON m.account_id = a.id
         LEFT JOIN departments d ON d.code = m.department_code
         LEFT JOIN member_cards c ON c.account_id = a.id
        WHERE m.status = 'active' AND (m.ends_at IS NULL OR m.ends_at > now())
          AND ($1 = ''
               OR a.display_name ILIKE '%' || $1 || '%'
               OR a.username ILIKE '%' || $1 || '%'
               OR a.title ILIKE '%' || $1 || '%'
               OR c.headline ILIKE '%' || $1 || '%'
               OR EXISTS (
                 SELECT 1 FROM unnest(COALESCE(c.skills, '{}'::text[])) skill
                  WHERE skill ILIKE '%' || $1 || '%'
               ))
        ORDER BY d.name, a.display_name
        LIMIT 20`,
      [term],
    );
    return r.rows.map((x) => ({
      id: x.id,
      displayName: x.display_name,
      title: x.title,
      departmentName: x.department_name,
      headline: x.headline || '',
      skills: x.skills || [],
    }));
  }
}

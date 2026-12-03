import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { pool } from '../../../platform/db';
import { readContext } from '../../membership/access';
import { escapeLike } from '../../../platform/sql';
import type { SessionAccount } from '../../../platform/session-account';

@Injectable()
export class MembersService {
  async detail(actor: SessionAccount, id: string) {
    await readContext(actor);
    if (actor.kind === 'observer') throw new ForbiddenException('observers cannot browse members');

    const r = await pool.query(
      `SELECT a.id, a.display_name, a.title, d.name AS department_name,
              c.headline, c.skills, c.bio, c.updated_at,
              m.status AS membership_status, m.ends_at
         FROM accounts a
         JOIN memberships m ON m.account_id = a.id
         LEFT JOIN departments d ON d.code = m.department_code
         LEFT JOIN member_cards c ON c.account_id = a.id
        WHERE a.id = $1 AND m.status IN ('active', 'ended')`,
      [id],
    );
    if (r.rowCount === 0) throw new NotFoundException('member not found');
    const x = r.rows[0];
    const current =
      x.membership_status === 'active' &&
      (!x.ends_at || new Date(x.ends_at).getTime() > Date.now());
    return {
      id: x.id,
      displayName: x.display_name,
      title: x.title,
      departmentName: x.department_name,
      headline: x.headline || '',
      skills: x.skills || [],
      bio: x.bio || '',
      current,
      updatedAt: x.updated_at,
    };
  }

  async search(
    actor: SessionAccount,
    q: string | undefined,
    page: { limit: number; offset: number } = { limit: 50, offset: 0 },
  ) {
    await readContext(actor);
    if (actor.kind === 'observer') throw new ForbiddenException('observers cannot browse members');

    const term = (q || '').trim();
    const r = await pool.query(
      `SELECT a.id, a.display_name, a.username, a.title, d.name AS department_name,
              c.headline, c.skills, m.status AS membership_status, m.ends_at
         FROM accounts a
         JOIN memberships m ON m.account_id = a.id
         LEFT JOIN departments d ON d.code = m.department_code
         LEFT JOIN member_cards c ON c.account_id = a.id
        WHERE m.status IN ('active', 'ended')
          AND ($1 = ''
               OR a.display_name ILIKE '%' || $1 || '%'
               OR a.username ILIKE '%' || $1 || '%'
               OR a.title ILIKE '%' || $1 || '%'
               OR c.headline ILIKE '%' || $1 || '%'
               OR EXISTS (
                 SELECT 1 FROM unnest(COALESCE(c.skills, '{}'::text[])) skill
                  WHERE skill ILIKE '%' || $1 || '%'
               ))
        ORDER BY d.name, a.display_name, a.id
        LIMIT $2 OFFSET $3`,
      [escapeLike(term), page.limit, page.offset],
    );
    return r.rows.map((x) => ({
      id: x.id,
      displayName: x.display_name,
      title: x.title,
      departmentName: x.department_name,
      headline: x.headline || '',
      skills: x.skills || [],
      current:
        x.membership_status === 'active' &&
        (!x.ends_at || new Date(x.ends_at).getTime() > Date.now()),
    }));
  }
}

import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { pool } from '../../../platform/db';
import { SessionAccount } from '../../../platform/session-account';
import { writeAudit } from '../../../platform/audit';
import { readContext, requireCulturalMember } from '../../membership/access';

@Injectable()
export class ConnectionsService {
  async getCard(actor: SessionAccount) {
    await readContext(actor);
    const r = await pool.query(
      'SELECT headline, skills, bio, updated_at FROM member_cards WHERE account_id = $1',
      [actor.id],
    );
    const row = r.rows[0];
    return {
      headline: row?.headline || '',
      skills: row?.skills || [],
      bio: row?.bio || '',
      updatedAt: row?.updated_at || null,
    };
  }

  async saveCard(
    actor: SessionAccount,
    input: { headline: string; skills: string[]; bio: string },
  ) {
    await requireCulturalMember(actor);
    const skills = input.skills.map((s) => s.trim()).filter(Boolean).slice(0, 10);
    await pool.query(
      `INSERT INTO member_cards (account_id, headline, skills, bio, updated_at)
       VALUES ($1, $2, $3, $4, now())
       ON CONFLICT (account_id) DO UPDATE
         SET headline = EXCLUDED.headline,
             skills = EXCLUDED.skills,
             bio = EXCLUDED.bio,
             updated_at = now()`,
      [actor.id, input.headline.trim(), skills, input.bio.trim()],
    );
    await writeAudit(actor.id, 'MEMBER_CARD_SAVED', 'account', actor.id);
    return this.getCard(actor);
  }

  async invite(
    actor: SessionAccount,
    input: { toId: string; topic: string; message: string },
  ) {
    await requireCulturalMember(actor);
    if (input.toId === actor.id) throw new ConflictException('cannot invite yourself');

    const target = await pool.query(
      `SELECT m.status FROM memberships m WHERE m.account_id = $1 LIMIT 1`,
      [input.toId],
    );
    if (target.rowCount === 0 || target.rows[0].status === 'pending') {
      throw new ConflictException('target is not a verified member');
    }

    const duplicate = await pool.query(
      `SELECT 1 FROM connections
        WHERE from_id = $1 AND to_id = $2 AND status = 'invited' LIMIT 1`,
      [actor.id, input.toId],
    );
    if (duplicate.rowCount) throw new ConflictException('an invitation is already pending');

    const r = await pool.query(
      `INSERT INTO connections (from_id, to_id, topic, message)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [actor.id, input.toId, input.topic.trim(), input.message.trim()],
    );
    await writeAudit(actor.id, 'CONNECTION_INVITED', 'connection', r.rows[0].id, {
      toId: input.toId,
    });
    return { id: r.rows[0].id, status: 'invited' };
  }

  async list(actor: SessionAccount, box: 'incoming' | 'outgoing') {
    await readContext(actor);
    const column = box === 'incoming' ? 'to_id' : 'from_id';
    const joinColumn = box === 'incoming' ? 'from_id' : 'to_id';
    const r = await pool.query(
      `SELECT c.id, c.topic, c.message, c.status, c.note, c.created_at,
              a.display_name AS counterpart_name, a.title AS counterpart_title,
              d.name AS counterpart_department
         FROM connections c
         JOIN accounts a ON a.id = c.${joinColumn}
         LEFT JOIN memberships m ON m.account_id = a.id
         LEFT JOIN departments d ON d.code = m.department_code
        WHERE c.${column} = $1
        ORDER BY c.created_at DESC`,
      [actor.id],
    );
    return r.rows.map((x) => ({
      id: x.id,
      topic: x.topic,
      message: x.message,
      status: x.status,
      note: x.note,
      createdAt: x.created_at,
      counterpartName: x.counterpart_name,
      counterpartTitle: x.counterpart_title,
      counterpartDepartment: x.counterpart_department,
    }));
  }

  async respond(actor: SessionAccount, id: string, accept: boolean) {
    await requireCulturalMember(actor);
    const r = await pool.query(
      `SELECT id, to_id, status FROM connections WHERE id = $1`,
      [id],
    );
    if (r.rowCount === 0) throw new NotFoundException('connection not found');
    if (r.rows[0].to_id !== actor.id) throw new ForbiddenException('only the recipient can respond');
    if (r.rows[0].status !== 'invited') throw new ConflictException('invitation is not pending');

    const updated = await pool.query(
      `UPDATE connections
          SET status = $2, responded_at = now()
        WHERE id = $1 AND status = 'invited'
        RETURNING id, status`,
      [id, accept ? 'accepted' : 'declined'],
    );
    if (updated.rowCount === 0) throw new ConflictException('connection changed concurrently');
    await writeAudit(actor.id, accept ? 'CONNECTION_ACCEPTED' : 'CONNECTION_DECLINED', 'connection', id);
    return updated.rows[0];
  }

  /** Read contract for Memory: completed connection facts. */
  async memorySource(actor: SessionAccount, connectionId: string) {
    await requireCulturalMember(actor);
    const r = await pool.query(
      'SELECT id, from_id, to_id, topic, status, completed_at FROM connections WHERE id = $1',
      [connectionId],
    );
    if (r.rowCount === 0) throw new NotFoundException('connection not found');
    const c = r.rows[0];
    if (c.from_id !== actor.id && c.to_id !== actor.id) {
      throw new ForbiddenException('not a participant');
    }
    if (c.status !== 'completed') throw new ConflictException('connection is not completed');
    return {
      title: c.topic as string,
      participants: [c.from_id as string, c.to_id as string],
      at: c.completed_at,
    };
  }

  async complete(actor: SessionAccount, id: string, note: string) {
    await requireCulturalMember(actor);
    const r = await pool.query(
      `SELECT id, from_id, to_id, status FROM connections WHERE id = $1`,
      [id],
    );
    if (r.rowCount === 0) throw new NotFoundException('connection not found');
    const row = r.rows[0];
    if (row.from_id !== actor.id && row.to_id !== actor.id) {
      throw new ForbiddenException('not a participant');
    }
    if (row.status !== 'accepted') throw new ConflictException('connection is not active');

    const updated = await pool.query(
      `UPDATE connections
          SET status = 'completed', note = $2, completed_at = now()
        WHERE id = $1 AND status = 'accepted'
        RETURNING id, status, note`,
      [id, note.trim()],
    );
    if (updated.rowCount === 0) throw new ConflictException('connection changed concurrently');
    await writeAudit(actor.id, 'CONNECTION_COMPLETED', 'connection', id);
    return updated.rows[0];
  }
}

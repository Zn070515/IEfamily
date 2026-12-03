import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { pool, withTx } from '../../../platform/db';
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

    let r;
    try {
      r = await pool.query(
        `INSERT INTO connections (from_id, to_id, topic, message)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [actor.id, input.toId, input.topic.trim(), input.message.trim()],
      );
    } catch (e: any) {
      // The partial unique index is the arbiter for concurrent invitations.
      if (e?.code === '23505') throw new ConflictException('an invitation is already pending');
      throw e;
    }
    await writeAudit(actor.id, 'CONNECTION_INVITED', 'connection', r.rows[0].id, {
      toId: input.toId,
    });
    return { id: r.rows[0].id, status: 'invited' };
  }

  async list(
    actor: SessionAccount,
    box: 'incoming' | 'outgoing',
    page: { limit: number; offset: number },
  ) {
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
        ORDER BY c.created_at DESC, c.id DESC
        LIMIT $2 OFFSET $3`,
      [actor.id, page.limit, page.offset],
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

  private async requireParticipantConnection(actor: SessionAccount, connectionId: string) {
    await requireCulturalMember(actor);
    const r = await pool.query('SELECT * FROM connections WHERE id = $1', [connectionId]);
    if (r.rowCount === 0) throw new NotFoundException('connection not found');
    const c = r.rows[0];
    if (c.from_id !== actor.id && c.to_id !== actor.id) {
      throw new ForbiddenException('not a participant');
    }
    return c;
  }

  async proposeSlot(
    actor: SessionAccount,
    connectionId: string,
    startsAt: Date,
    minutes: number,
  ) {
    await requireCulturalMember(actor);
    if (startsAt.getTime() <= Date.now()) {
      throw new ConflictException('slot must be in the future');
    }

    return withTx(async (c) => {
      // Lock the connection so a concurrent confirmation cannot slip between
      // the "no confirmed time" check and the insert.
      const conn = await c.query('SELECT * FROM connections WHERE id = $1 FOR UPDATE', [
        connectionId,
      ]);
      if (conn.rowCount === 0) throw new NotFoundException('connection not found');
      const connection = conn.rows[0];
      if (connection.from_id !== actor.id && connection.to_id !== actor.id) {
        throw new ForbiddenException('not a participant');
      }
      if (connection.status !== 'accepted') {
        throw new ConflictException('connection is not active');
      }
      const confirmed = await c.query(
        `SELECT 1 FROM connection_slots WHERE connection_id = $1 AND status = 'confirmed'`,
        [connectionId],
      );
      if ((confirmed.rowCount ?? 0) > 0) {
        throw new ConflictException(
          'a time is already confirmed; cancel it before proposing a new time',
        );
      }
      const r = await c.query(
        `INSERT INTO connection_slots (connection_id, proposed_by, starts_at, minutes)
         VALUES ($1, $2, $3, $4)
         RETURNING id, connection_id, proposed_by, starts_at, minutes, status`,
        [connectionId, actor.id, startsAt, minutes],
      );
      return this.slotView(r.rows[0], actor.id);
    });
  }

  /** Cancel a proposed or confirmed time; a new proposal can then be made. */
  async cancelSlot(actor: SessionAccount, connectionId: string, slotId: string) {
    await requireCulturalMember(actor);
    await withTx(async (c) => {
      const conn = await c.query('SELECT * FROM connections WHERE id = $1 FOR UPDATE', [
        connectionId,
      ]);
      if (conn.rowCount === 0) throw new NotFoundException('connection not found');
      const connection = conn.rows[0];
      if (connection.from_id !== actor.id && connection.to_id !== actor.id) {
        throw new ForbiddenException('not a participant');
      }
      const slot = await c.query(
        'SELECT id, status FROM connection_slots WHERE id = $1 AND connection_id = $2',
        [slotId, connectionId],
      );
      if (slot.rowCount === 0) throw new NotFoundException('slot not found');
      if (!['proposed', 'confirmed'].includes(slot.rows[0].status)) {
        throw new ConflictException('slot cannot be cancelled');
      }
      await c.query(`UPDATE connection_slots SET status = 'cancelled' WHERE id = $1`, [slotId]);
      await writeAudit(
        actor.id,
        'CONNECTION_SLOT_CANCELLED',
        'connection',
        connectionId,
        { slotId, previous: slot.rows[0].status },
        c,
      );
    });
    return this.listSlots(actor, connectionId);
  }

  async listSlots(actor: SessionAccount, connectionId: string) {
    await this.requireParticipantConnection(actor, connectionId);
    const r = await pool.query(
      `SELECT s.id, s.connection_id, s.proposed_by, s.starts_at, s.minutes, s.status,
              a.display_name AS proposer_name
         FROM connection_slots s JOIN accounts a ON a.id = s.proposed_by
        WHERE s.connection_id = $1
        ORDER BY s.starts_at`,
      [connectionId],
    );
    return r.rows.map((row) => ({
      id: row.id,
      startsAt: row.starts_at,
      minutes: row.minutes,
      status: row.status,
      proposedBy: row.proposed_by,
      proposerName: row.proposer_name,
      mine: row.proposed_by === actor.id,
    }));
  }

  private slotView(row: any, actorId: string) {
    return {
      id: row.id,
      startsAt: row.starts_at,
      minutes: row.minutes,
      status: row.status,
      proposedBy: row.proposed_by,
      mine: row.proposed_by === actorId,
    };
  }

  async confirmSlot(actor: SessionAccount, connectionId: string, slotId: string) {
    await this.requireParticipantConnection(actor, connectionId);

    await withTx(async (c) => {
      const conn = await c.query('SELECT status FROM connections WHERE id = $1 FOR UPDATE', [
        connectionId,
      ]);
      if (conn.rows[0]?.status !== 'accepted') {
        throw new ConflictException('connection is not active');
      }
      const slot = await c.query(
        `SELECT id, proposed_by, status, starts_at
           FROM connection_slots WHERE id = $1 AND connection_id = $2`,
        [slotId, connectionId],
      );
      if (slot.rowCount === 0) throw new NotFoundException('slot not found');
      if (new Date(slot.rows[0].starts_at).getTime() <= Date.now()) {
        throw new ConflictException('slot has expired');
      }
      // Confirmation is the counterpart's consent; a proposer cannot accept
      // their own offer on the other participant's behalf.
      if (slot.rows[0].proposed_by === actor.id) {
        throw new ForbiddenException('the proposer cannot confirm their own slot');
      }
      // Declined times cannot be revived, and one connection has one time.
      if (slot.rows[0].status !== 'proposed') {
        throw new ConflictException('slot is not open for confirmation');
      }
      const already = await c.query(
        `SELECT 1 FROM connection_slots WHERE connection_id = $1 AND status = 'confirmed'`,
        [connectionId],
      );
      if ((already.rowCount ?? 0) > 0) {
        throw new ConflictException('a time is already confirmed; propose a reschedule');
      }

      const updated = await c.query(
        `UPDATE connection_slots SET status = 'confirmed' WHERE id = $1 AND status = 'proposed'`,
        [slotId],
      );
      if (updated.rowCount === 0) throw new ConflictException('slot changed concurrently');
      await c.query(
        `UPDATE connection_slots SET status = 'declined'
          WHERE connection_id = $1 AND id <> $2 AND status = 'proposed'`,
        [connectionId, slotId],
      );
    });
    return this.listSlots(actor, connectionId);
  }

  /** Read contract for Inbox: invitations waiting on this member. */
  async pendingInvitations(accountId: string) {
    const r = await pool.query(
      `SELECT c.id, c.topic, c.message, c.created_at, a.display_name AS from_name
         FROM connections c JOIN accounts a ON a.id = c.from_id
        WHERE c.to_id = $1 AND c.status = 'invited'
        ORDER BY c.created_at DESC
        LIMIT 20`,
      [accountId],
    );
    return r.rows.map((x) => ({
      id: x.id,
      topic: x.topic,
      message: x.message,
      createdAt: x.created_at,
      fromName: x.from_name,
    }));
  }

  /** Read contract for Inbox: proposals from the counterpart awaiting confirmation. */
  async pendingProposals(accountId: string) {
    const r = await pool.query(
      `SELECT s.id, s.starts_at, s.minutes, c.id AS connection_id, c.topic,
              a.display_name AS proposer_name
         FROM connection_slots s
         JOIN connections c ON c.id = s.connection_id
         JOIN accounts a ON a.id = s.proposed_by
        WHERE s.status = 'proposed'
          AND s.starts_at > now()
          AND s.proposed_by <> $1
          AND c.status = 'accepted'
          AND (c.from_id = $1 OR c.to_id = $1)
        ORDER BY s.starts_at
        LIMIT 20`,
      [accountId],
    );
    return r.rows.map((x) => ({
      id: x.id,
      connectionId: x.connection_id,
      topic: x.topic,
      startsAt: x.starts_at,
      minutes: x.minutes,
      proposerName: x.proposer_name,
    }));
  }

  /** Read contract for Schedule: confirmed upcoming slots for a member. */
  async upcomingScheduled(accountId: string) {
    const r = await pool.query(
      `SELECT s.id, s.starts_at, s.minutes, c.id AS connection_id, c.topic,
              CASE WHEN c.from_id = $1 THEN to_acc.display_name ELSE from_acc.display_name END AS counterpart
         FROM connection_slots s
         JOIN connections c ON c.id = s.connection_id
         JOIN accounts from_acc ON from_acc.id = c.from_id
         JOIN accounts to_acc ON to_acc.id = c.to_id
        WHERE s.status = 'confirmed'
          AND (c.from_id = $1 OR c.to_id = $1)
          AND s.starts_at >= now() - interval '1 hour'
        ORDER BY s.starts_at
        LIMIT 20`,
      [accountId],
    );
    return r.rows.map((x) => ({
      id: x.id,
      connectionId: x.connection_id,
      title: x.topic,
      startsAt: x.starts_at,
      minutes: x.minutes,
      counterpart: x.counterpart,
    }));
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

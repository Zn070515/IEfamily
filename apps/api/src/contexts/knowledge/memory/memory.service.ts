import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { pool, withTx } from '../../../platform/db';
import { readContext } from '../../membership/access';
import { writeAudit } from '../../../platform/audit';
import type { SessionAccount } from '../../../platform/session-account';
import { ConnectionsService } from '../../social/connections/connections.service';
import { GamesService } from '../../experience/games/games.service';

type Source = { title: string; participants: string[]; at: unknown };

@Injectable()
export class MemoryService {
  constructor(
    private readonly connections: ConnectionsService,
    private readonly games: GamesService,
  ) {}

  async createFromConnection(actor: SessionAccount, connectionId: string, summary: string) {
    const source = await this.connections.memorySource(actor, connectionId);
    return this.create('mentor', 'connection', connectionId, source, actor, summary);
  }

  async createFromGame(actor: SessionAccount, roomId: string, summary: string) {
    const source = await this.games.memorySource(actor, roomId);
    return this.create('game', 'game_room', roomId, source, actor, summary);
  }

  private async create(
    kind: 'mentor' | 'game',
    sourceType: 'connection' | 'game_room',
    sourceId: string,
    source: Source,
    actor: SessionAccount,
    summary: string,
  ) {
    const occurredAt = source.at ? new Date(source.at as string) : new Date();

    const inserted = await withTx(async (c) => {
      const ins = await c.query(
        `INSERT INTO memories (kind, source_type, source_id, title, occurred_at, created_by)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (source_type, source_id) DO NOTHING
         RETURNING id`,
        [kind, sourceType, sourceId, source.title, occurredAt, actor.id],
      );
      if (ins.rowCount === 0) return null;

      const memoryId = ins.rows[0].id;
      for (const accountId of source.participants) {
        await c.query(
          `INSERT INTO memory_participants (memory_id, account_id)
           VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [memoryId, accountId],
        );
      }
      await c.query(
        `INSERT INTO memory_contributions (memory_id, account_id, summary)
         VALUES ($1, $2, $3)`,
        [memoryId, actor.id, summary.trim()],
      );
      await writeAudit(actor.id, 'MEMORY_RECORDED', 'memory', memoryId, {
        kind,
        sourceType,
        sourceId,
      }, c);
      return memoryId as string;
    });

    if (inserted) return this.get(actor, inserted);
    // Idempotent: the shared fact already exists; each participant adds their own view.
    const existing = await pool.query(
      'SELECT id FROM memories WHERE source_type = $1 AND source_id = $2',
      [sourceType, sourceId],
    );
    if (existing.rowCount === 0) throw new NotFoundException('memory not found');
    return this.get(actor, existing.rows[0].id);
  }

  async addContribution(actor: SessionAccount, memoryId: string, summary: string) {
    await readContext(actor);
    const member = await pool.query(
      'SELECT 1 FROM memory_participants WHERE memory_id = $1 AND account_id = $2',
      [memoryId, actor.id],
    );
    if (member.rowCount === 0) throw new ForbiddenException('not a memory participant');

    await pool.query(
      `INSERT INTO memory_contributions (memory_id, account_id, summary)
       VALUES ($1, $2, $3)
       ON CONFLICT (memory_id, account_id) DO UPDATE
         SET summary = EXCLUDED.summary, updated_at = now()`,
      [memoryId, actor.id, summary.trim()],
    );
    await writeAudit(actor.id, 'MEMORY_CONTRIBUTED', 'memory', memoryId);
    return this.get(actor, memoryId);
  }

  async list(
    actor: SessionAccount,
    page: { limit: number; offset: number } = { limit: 50, offset: 0 },
  ) {
    await readContext(actor);
    const r = await pool.query(
      `SELECT m.id, m.kind, m.title, m.occurred_at, m.created_at,
              (SELECT json_agg(json_build_object(
                        'accountId', c.account_id,
                        'displayName', a.display_name,
                        'summary', c.summary,
                        'updatedAt', c.updated_at) ORDER BY c.created_at)
                 FROM memory_contributions c JOIN accounts a ON a.id = c.account_id
                WHERE c.memory_id = m.id) AS contributions,
              (SELECT array_agg(a2.display_name ORDER BY a2.display_name)
                 FROM memory_participants mp JOIN accounts a2 ON a2.id = mp.account_id
                WHERE mp.memory_id = m.id) AS participant_names
         FROM memories m
         JOIN memory_participants me ON me.memory_id = m.id AND me.account_id = $1
        ORDER BY m.occurred_at DESC, m.id DESC
        LIMIT $2 OFFSET $3`,
      [actor.id, page.limit, page.offset],
    );
    return r.rows.map((x) => ({
      id: x.id,
      kind: x.kind,
      title: x.title,
      occurredAt: x.occurred_at,
      createdAt: x.created_at,
      participants: x.participant_names || [],
      contributions: x.contributions || [],
    }));
  }

  async get(actor: SessionAccount, id: string) {
    await readContext(actor);
    const member = await pool.query(
      'SELECT 1 FROM memory_participants WHERE memory_id = $1 AND account_id = $2',
      [id, actor.id],
    );
    if (member.rowCount === 0) throw new ForbiddenException('not a memory participant');

    const r = await pool.query(
      `SELECT m.id, m.kind, m.title, m.occurred_at, m.created_at,
              (SELECT json_agg(json_build_object(
                        'accountId', c.account_id,
                        'displayName', a.display_name,
                        'summary', c.summary,
                        'updatedAt', c.updated_at) ORDER BY c.created_at)
                 FROM memory_contributions c JOIN accounts a ON a.id = c.account_id
                WHERE c.memory_id = m.id) AS contributions,
              (SELECT array_agg(a2.display_name ORDER BY a2.display_name)
                 FROM memory_participants mp JOIN accounts a2 ON a2.id = mp.account_id
                WHERE mp.memory_id = m.id) AS participant_names
         FROM memories m WHERE m.id = $1`,
      [id],
    );
    if (r.rowCount === 0) throw new NotFoundException('memory not found');
    const x = r.rows[0];
    return {
      id: x.id,
      kind: x.kind,
      title: x.title,
      occurredAt: x.occurred_at,
      createdAt: x.created_at,
      participants: x.participant_names || [],
      contributions: x.contributions || [],
    };
  }
}

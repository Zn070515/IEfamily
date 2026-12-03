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
    const inserted = await withTx(async (c) => {
      const ins = await c.query(
        `INSERT INTO memories (kind, source_type, source_id, title, summary, created_by)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (source_type, source_id) DO NOTHING
         RETURNING id`,
        [kind, sourceType, sourceId, source.title, summary.trim(), actor.id],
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
      await writeAudit(actor.id, 'MEMORY_RECORDED', 'memory', memoryId, {
        kind,
        sourceType,
        sourceId,
      }, c);
      return memoryId as string;
    });

    if (inserted) return this.get(actor, inserted);
    // Idempotent: the source already has a frozen memory; return it unchanged.
    const existing = await pool.query(
      'SELECT id FROM memories WHERE source_type = $1 AND source_id = $2',
      [sourceType, sourceId],
    );
    if (existing.rowCount === 0) throw new NotFoundException('memory not found');
    return this.get(actor, existing.rows[0].id);
  }

  async list(actor: SessionAccount) {
    await readContext(actor);
    const r = await pool.query(
      `SELECT m.id, m.kind, m.title, m.summary, m.created_at,
              array_agg(a.display_name ORDER BY a.display_name) AS participant_names
         FROM memories m
         JOIN memory_participants me ON me.memory_id = m.id AND me.account_id = $1
         JOIN memory_participants allp ON allp.memory_id = m.id
         JOIN accounts a ON a.id = allp.account_id
        GROUP BY m.id
        ORDER BY m.created_at DESC
        LIMIT 50`,
      [actor.id],
    );
    return r.rows.map((x) => ({
      id: x.id,
      kind: x.kind,
      title: x.title,
      summary: x.summary,
      createdAt: x.created_at,
      participants: x.participant_names,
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
      `SELECT m.id, m.kind, m.title, m.summary, m.created_at,
              array_agg(a.display_name ORDER BY a.display_name) AS participant_names
         FROM memories m
         JOIN memory_participants allp ON allp.memory_id = m.id
         JOIN accounts a ON a.id = allp.account_id
        WHERE m.id = $1
        GROUP BY m.id`,
      [id],
    );
    if (r.rowCount === 0) throw new NotFoundException('memory not found');
    const x = r.rows[0];
    return {
      id: x.id,
      kind: x.kind,
      title: x.title,
      summary: x.summary,
      createdAt: x.created_at,
      participants: x.participant_names,
    };
  }
}

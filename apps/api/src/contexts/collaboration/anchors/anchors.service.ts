import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { pool } from '../../../platform/db';
import type { SessionAccount } from '../../../platform/session-account';
import { writeAudit } from '../../../platform/audit';
import { readContext, requireActiveMember } from '../../membership/access';

export type LinkInput = {
  kind: 'project' | 'memory' | 'handover' | 'asset' | 'external';
  refId?: string | null;
  url?: string | null;
  label: string;
};

/**
 * Shared business anchors group links to objects owned by other contexts.
 * Links are opaque references: reading an anchor never grants access to its
 * targets, and every target page re-checks its own authorization.
 */
@Injectable()
export class AnchorsService {
  async list(actor: SessionAccount) {
    await readContext(actor);
    const r = await pool.query(
      `SELECT a.id, a.title, a.description, a.created_at,
              count(l.id)::int AS link_count
         FROM anchors a LEFT JOIN anchor_links l ON l.anchor_id = a.id
        GROUP BY a.id
        ORDER BY a.created_at DESC
        LIMIT 50`,
    );
    return r.rows.map((x) => ({
      id: x.id,
      title: x.title,
      description: x.description,
      createdAt: x.created_at,
      linkCount: x.link_count,
    }));
  }

  async create(actor: SessionAccount, input: { title: string; description: string }) {
    await requireActiveMember(actor);
    const r = await pool.query(
      `INSERT INTO anchors (title, description, created_by)
       VALUES ($1, $2, $3) RETURNING id`,
      [input.title.trim(), input.description.trim(), actor.id],
    );
    await writeAudit(actor.id, 'ANCHOR_CREATED', 'anchor', r.rows[0].id);
    return this.get(actor, r.rows[0].id);
  }

  async get(actor: SessionAccount, id: string) {
    await readContext(actor);
    const r = await pool.query(
      'SELECT id, title, description, created_by, created_at FROM anchors WHERE id = $1',
      [id],
    );
    if (r.rowCount === 0) throw new NotFoundException('anchor not found');
    const links = await pool.query(
      `SELECT id, kind, ref_id, url, label, created_at
         FROM anchor_links WHERE anchor_id = $1 ORDER BY created_at`,
      [id],
    );
    const a = r.rows[0];
    return {
      id: a.id,
      title: a.title,
      description: a.description,
      createdBy: a.created_by,
      createdAt: a.created_at,
      links: links.rows.map((x) => ({
        id: x.id,
        kind: x.kind,
        refId: x.ref_id,
        url: x.url,
        label: x.label,
        createdAt: x.created_at,
      })),
    };
  }

  async addLink(actor: SessionAccount, anchorId: string, input: LinkInput) {
    await requireActiveMember(actor);
    const anchor = await pool.query('SELECT 1 FROM anchors WHERE id = $1', [anchorId]);
    if (anchor.rowCount === 0) throw new NotFoundException('anchor not found');

    const url = input.kind === 'external' ? (input.url || '').trim() : null;
    if (input.kind === 'external' && !url) {
      throw new ConflictException('external link requires a url');
    }

    const r = await pool.query(
      `INSERT INTO anchor_links (anchor_id, kind, ref_id, url, label, created_by)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [
        anchorId,
        input.kind,
        input.kind === 'external' ? null : input.refId,
        url,
        input.label.trim(),
        actor.id,
      ],
    );
    await writeAudit(actor.id, 'ANCHOR_LINK_ADDED', 'anchor', anchorId, {
      kind: input.kind,
      linkId: r.rows[0].id,
    });
    return this.get(actor, anchorId);
  }
}

import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { pool } from '../../../platform/db';
import { escapeLike } from '../../../platform/sql';
import type { SessionAccount } from '../../../platform/session-account';
import { writeAudit } from '../../../platform/audit';
import { readContext, requireActiveMember } from '../../membership/access';
import { ProjectsAccessService } from '../../collaboration/projects/projects-access.service';
import { HeritageService } from '../../knowledge/heritage/heritage.service';
import { MemoryService } from '../../knowledge/memory/memory.service';

export type LinkInput = {
  kind: 'project' | 'memory' | 'handover' | 'asset' | 'external';
  refId?: string | null;
  url?: string | null;
  label: string;
};

type LinkRow = {
  id: string;
  kind: LinkInput['kind'];
  ref_id: string | null;
  url: string | null;
  label: string;
  created_at: Date;
};

/**
 * Shared business anchors group links to objects owned by other contexts.
 * A link is only returned to a viewer who may read its target: the anchor is
 * an index, not a permission grant. Anchors own no business state.
 */
@Injectable()
export class AnchorsService {
  constructor(
    private readonly projects: ProjectsAccessService,
    private readonly heritage: HeritageService,
    private readonly memory: MemoryService,
  ) {}

  private async canReadLink(actor: SessionAccount, link: LinkRow): Promise<boolean> {
    if (link.kind === 'external') return true;
    if (!link.ref_id) return false;
    try {
      if (link.kind === 'project') await this.projects.requireRead(actor, link.ref_id);
      else if (link.kind === 'asset') await this.heritage.getAsset(actor, link.ref_id);
      else if (link.kind === 'handover') await this.heritage.getHandover(actor, link.ref_id);
      else if (link.kind === 'memory') await this.memory.get(actor, link.ref_id);
      else return false;
      return true;
    } catch (e) {
      if (e instanceof ForbiddenException || e instanceof NotFoundException) return false;
      throw e;
    }
  }

  private async visibleLinks(actor: SessionAccount, links: LinkRow[]) {
    const checks = await Promise.all(links.map((link) => this.canReadLink(actor, link)));
    return links.filter((_, i) => checks[i]);
  }

  private async anchorRows(limit = 500) {
    const r = await pool.query(
      `SELECT a.id, a.title, a.description, a.created_by, a.created_at,
              l.id AS link_id, l.kind, l.ref_id, l.url, l.label, l.created_at AS link_at
         FROM anchors a LEFT JOIN anchor_links l ON l.anchor_id = a.id
        ORDER BY a.created_at DESC, l.created_at
        LIMIT $1`,
      [limit * 4],
    );
    const anchors = new Map<
      string,
      {
        id: string;
        title: string;
        description: string;
        createdBy: string;
        createdAt: Date;
        links: LinkRow[];
      }
    >();
    for (const row of r.rows) {
      if (!anchors.has(row.id)) {
        anchors.set(row.id, {
          id: row.id,
          title: row.title,
          description: row.description,
          createdBy: row.created_by,
          createdAt: row.created_at,
          links: [],
        });
      }
      if (row.link_id) {
        anchors.get(row.id)!.links.push({
          id: row.link_id,
          kind: row.kind,
          ref_id: row.ref_id,
          url: row.url,
          label: row.label,
          created_at: row.link_at,
        });
      }
    }
    return [...anchors.values()].slice(0, limit);
  }

  private isVisible(
    actor: SessionAccount,
    anchor: { createdBy: string },
    visibleLinks: LinkRow[],
  ) {
    // The creator always sees their own anchor; everyone else needs at least
    // one link they may read, so titles/descriptions cannot leak an internal
    // business object through the anchor itself.
    return anchor.createdBy === actor.id || visibleLinks.length > 0;
  }

  async list(actor: SessionAccount) {
    await readContext(actor);
    const out = [];
    for (const anchor of await this.anchorRows(200)) {
      const visible = await this.visibleLinks(actor, anchor.links);
      if (!this.isVisible(actor, anchor, visible)) continue;
      out.push({
        id: anchor.id,
        title: anchor.title,
        description: anchor.description,
        createdAt: anchor.createdAt,
        linkCount: visible.length,
      });
    }
    return out;
  }

  /** Read contract for Search: only anchors the actor may see. */
  async search(actor: SessionAccount, term: string, limit = 10) {
    await readContext(actor);
    if (!term) return [];
    const r = await pool.query(
      `SELECT id, title, description, created_by, created_at FROM anchors
        WHERE title ILIKE '%' || $1 || '%' OR description ILIKE '%' || $1 || '%'
        ORDER BY created_at DESC
        LIMIT 50`,
      [escapeLike(term)],
    );
    const ids = r.rows.map((x) => x.id);
    if (ids.length === 0) return [];
    const links = await pool.query(
      `SELECT id, anchor_id, kind, ref_id, url, label, created_at
         FROM anchor_links WHERE anchor_id = ANY($1::uuid[])`,
      [ids],
    );
    const byAnchor = new Map<string, LinkRow[]>();
    for (const link of links.rows) {
      if (!byAnchor.has(link.anchor_id)) byAnchor.set(link.anchor_id, []);
      byAnchor.get(link.anchor_id)!.push({
        id: link.id,
        kind: link.kind,
        ref_id: link.ref_id,
        url: link.url,
        label: link.label,
        created_at: link.created_at,
      });
    }
    const out = [];
    for (const row of r.rows) {
      const anchor = {
        id: row.id,
        title: row.title,
        description: row.description,
        createdBy: row.created_by,
        createdAt: row.created_at,
        links: byAnchor.get(row.id) || [],
      };
      const visible = await this.visibleLinks(actor, anchor.links);
      if (!this.isVisible(actor, anchor, visible)) continue;
      out.push({ id: anchor.id, title: anchor.title, description: anchor.description });
      if (out.length >= limit) break;
    }
    return out;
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
    const visible = await this.visibleLinks(actor, links.rows);
    if (!this.isVisible(actor, { createdBy: a.created_by }, visible)) {
      throw new NotFoundException('anchor not found');
    }
    return {
      id: a.id,
      title: a.title,
      description: a.description,
      createdBy: a.created_by,
      createdAt: a.created_at,
      links: visible.map((x) => ({
        id: x.id,
        kind: x.kind,
        refId: x.ref_id,
        url: x.url,
        label: x.label,
        createdAt: x.created_at,
      })),
    };
  }

  /** Writes must prove the target exists and is readable by the actor. */
  private async assertLinkTarget(actor: SessionAccount, input: LinkInput) {
    if (input.kind === 'external') return;
    if (!input.refId) throw new ConflictException('link target is required');
    if (input.kind === 'project') await this.projects.requireRead(actor, input.refId);
    else if (input.kind === 'asset') await this.heritage.getAsset(actor, input.refId);
    else if (input.kind === 'handover') await this.heritage.getHandover(actor, input.refId);
    else if (input.kind === 'memory') await this.memory.get(actor, input.refId);
  }

  async addLink(actor: SessionAccount, anchorId: string, input: LinkInput) {
    await requireActiveMember(actor);
    const anchor = await pool.query(
      'SELECT id, created_by FROM anchors WHERE id = $1',
      [anchorId],
    );
    if (anchor.rowCount === 0) throw new NotFoundException('anchor not found');
    const links = await pool.query(
      `SELECT id, kind, ref_id, url, label, created_at
         FROM anchor_links WHERE anchor_id = $1`,
      [anchorId],
    );
    const visible = await this.visibleLinks(actor, links.rows);
    if (!this.isVisible(actor, { createdBy: anchor.rows[0].created_by }, visible)) {
      throw new NotFoundException('anchor not found');
    }
    await this.assertLinkTarget(actor, input);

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

import { Injectable } from '@nestjs/common';
import { pool } from '../../../platform/db';
import { escapeLike } from '../../../platform/sql';
import type { SessionAccount } from '../../../platform/session-account';
import { readContext } from '../../membership/access';
import { MembersService } from '../../social/members/members.service';
import { ProjectSearchService } from '../../collaboration/projects/project-search.service';
import { KnowledgeSearchService } from '../../knowledge/search/knowledge-search.service';

export type SearchItem = {
  type: 'member' | 'project' | 'asset' | 'handover' | 'memory' | 'anchor';
  id: string;
  title: string;
  subtitle: string;
};

/**
 * Unified discovery entry. Every source enforces its own read rules; this
 * service only merges the already-authorized result sets.
 */
@Injectable()
export class SearchService {
  constructor(
    private readonly members: MembersService,
    private readonly projects: ProjectSearchService,
    private readonly knowledge: KnowledgeSearchService,
  ) {}

  async search(actor: SessionAccount, rawTerm?: string): Promise<SearchItem[]> {
    await readContext(actor);
    const term = (rawTerm || '').trim().slice(0, 80);
    if (!term) return [];

    const [members, projects, knowledge, anchors] = await Promise.all([
      // Teachers may read public work but do not browse the member directory.
      actor.kind === 'observer'
        ? Promise.resolve([])
        : this.members.search(actor, term).then((rows) => rows.slice(0, 10)),
      this.projects.search(actor, term),
      this.knowledge.search(actor, term),
      this.searchAnchors(term),
    ]);

    return [
      ...members.map((m: any) => ({
        type: 'member' as const,
        id: m.id,
        title: m.displayName,
        subtitle: [m.title, m.departmentName].filter(Boolean).join(' · '),
      })),
      ...projects.map((p) => ({
        type: 'project' as const,
        id: p.id,
        title: p.title,
        subtitle: `${p.mode === 'internal' ? '内部项目' : '公开项目'} · ${
          p.status === 'completed' ? '已结束' : '进行中'
        }`,
      })),
      ...knowledge.assets.map((a) => ({
        type: 'asset' as const,
        id: a.id,
        title: a.title,
        subtitle: `${a.projectTitle} · 资产 V${a.version}`,
      })),
      ...knowledge.handovers.map((h) => ({
        type: 'handover' as const,
        id: h.id,
        title: h.projectTitle,
        subtitle: h.summary.slice(0, 80),
      })),
      ...knowledge.memories.map((m) => ({
        type: 'memory' as const,
        id: m.id,
        title: m.title,
        subtitle: new Date(m.occurredAt).toLocaleDateString('zh-CN'),
      })),
      ...anchors.map((a) => ({
        type: 'anchor' as const,
        id: a.id,
        title: a.title,
        subtitle: a.description || '业务锚点',
      })),
    ];
  }

  private async searchAnchors(term: string) {
    const r = await pool.query(
      `SELECT id, title, description FROM anchors
        WHERE title ILIKE '%' || $1 || '%' OR description ILIKE '%' || $1 || '%'
        ORDER BY created_at DESC
        LIMIT 10`,
      [escapeLike(term)],
    );
    return r.rows.map((x) => ({
      id: x.id,
      title: x.title,
      description: x.description,
    }));
  }
}

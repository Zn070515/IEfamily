import { Injectable } from '@nestjs/common';
import { pool } from '../../../platform/db';
import { escapeLike } from '../../../platform/sql';
import type { SessionAccount } from '../../../platform/session-account';
import { ProjectsAccessService } from '../../collaboration/projects/projects-access.service';
import { ProjectSearchService } from '../../collaboration/projects/project-search.service';
import { HeritageService } from '../heritage/heritage.service';

export type AssetSearchItem = {
  id: string;
  title: string;
  projectId: string;
  projectTitle: string;
  version: number;
};
export type MemorySearchItem = { id: string; title: string; occurredAt: Date };
export type HandoverSearchItem = {
  id: string;
  projectTitle: string;
  summary: string;
};

/** Read contract for Discovery: knowledge items the actor may already read. */
@Injectable()
export class KnowledgeSearchService {
  constructor(
    private readonly access: ProjectsAccessService,
    private readonly projectSearch: ProjectSearchService,
    private readonly heritage: HeritageService,
  ) {}

  async search(actor: SessionAccount, term: string) {
    if (!term) return { assets: [], memories: [], handovers: [] };
    const like = escapeLike(term);
    const readable = await this.access.readableProjectIds(actor);

    const assetRows = readable.length
      ? (
          await pool.query(
            `SELECT a.id, a.title, a.project_id, max(v.version) AS version
               FROM assets a
               JOIN asset_versions v ON v.asset_id = a.id
              WHERE a.project_id = ANY($1::uuid[])
                AND (a.title ILIKE '%' || $2 || '%' OR v.content ILIKE '%' || $2 || '%')
              GROUP BY a.id, a.title, a.project_id
              ORDER BY max(a.created_at) DESC
              LIMIT 10`,
            [readable, like],
          )
        ).rows
      : [];
    const titles = await this.projectSearch.titlesFor([
      ...new Set(assetRows.map((x) => x.project_id)),
    ]);
    const assets = assetRows.map((x) => ({
      id: x.id,
      title: x.title,
      projectId: x.project_id,
      projectTitle: titles[x.project_id] || '',
      version: Number(x.version),
    }));

    const memories = (
      await pool.query(
        `SELECT m.id, m.title, m.occurred_at
           FROM memories m
           JOIN memory_participants me ON me.memory_id = m.id AND me.account_id = $1
          WHERE m.title ILIKE '%' || $2 || '%'
             OR EXISTS (
                  SELECT 1 FROM memory_contributions c
                   WHERE c.memory_id = m.id AND c.summary ILIKE '%' || $2 || '%'
                )
          ORDER BY m.occurred_at DESC
          LIMIT 10`,
        [actor.id, like],
      )
    ).rows.map((x) => ({ id: x.id, title: x.title, occurredAt: x.occurred_at }));

    // Heritage applies project and successor-department access itself.
    const handovers = await this.heritage.searchVisibleHandovers(actor, term);

    return { assets, memories, handovers };
  }
}

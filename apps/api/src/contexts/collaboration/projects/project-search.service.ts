import { Injectable } from '@nestjs/common';
import { pool } from '../../../platform/db';
import { escapeLike } from '../../../platform/sql';
import type { SessionAccount } from '../../../platform/session-account';
import { ProjectsAccessService } from './projects-access.service';

export type ProjectSearchItem = {
  id: string;
  title: string;
  status: string;
  mode: string;
};

/** Read contract for Discovery: projects the actor may read, filtered by title. */
@Injectable()
export class ProjectSearchService {
  constructor(private readonly access: ProjectsAccessService) {}

  async search(actor: SessionAccount, term: string, limit = 10): Promise<ProjectSearchItem[]> {
    const readable = await this.access.readableProjectIds(actor);
    if (readable.length === 0 || !term) return [];
    const r = await pool.query(
      `SELECT id, title, status, mode FROM projects
        WHERE id = ANY($1::uuid[])
          AND title ILIKE '%' || $2 || '%'
        ORDER BY created_at DESC
        LIMIT $3`,
      [readable, escapeLike(term), limit],
    );
    return r.rows.map((x) => ({
      id: x.id,
      title: x.title,
      status: x.status,
      mode: x.mode,
    }));
  }

  /** Display-only titles for ids the caller already proved it may read. */
  async titlesFor(ids: string[]): Promise<Record<string, string>> {
    if (ids.length === 0) return {};
    const r = await pool.query('SELECT id, title FROM projects WHERE id = ANY($1::uuid[])', [ids]);
    return Object.fromEntries(r.rows.map((x) => [x.id, x.title]));
  }
}

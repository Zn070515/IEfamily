import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { pool, withTx } from '../../../platform/db';
import { readContext, requireActiveMember } from '../../membership/access';
import type { SessionAccount } from '../../../platform/session-account';

export type ProjectRecord = {
  id: string;
  title: string;
  mode: 'public' | 'internal';
  status: 'active' | 'completed';
  created_by: string;
};

@Injectable()
export class ProjectsAccessService {
  async projectOrThrow(projectId: string): Promise<ProjectRecord> {
    const r = await pool.query(
      'SELECT id, title, mode, status, created_by FROM projects WHERE id = $1',
      [projectId],
    );
    if (r.rowCount === 0) throw new NotFoundException('project not found');
    return r.rows[0];
  }

  async isParticipant(accountId: string, projectId: string): Promise<string | null> {
    const r = await pool.query(
      'SELECT role FROM project_participants WHERE project_id = $1 AND account_id = $2',
      [projectId, accountId],
    );
    return r.rows[0]?.role || null;
  }

  /**
   * Read access: verified members; public projects are read-only for alumni,
   * internal projects only for currently active participants (B-AUTH).
   */
  async requireRead(actor: SessionAccount, projectId: string) {
    const { active } = await readContext(actor);
    const project = await this.projectOrThrow(projectId);
    const role = await this.isParticipant(actor.id, projectId);
    if (project.mode === 'internal' && (!role || !active)) {
      throw new ForbiddenException('internal project');
    }
    return { project, role, active };
  }

  /** Write access: current membership + participation + active project. */
  async requireWrite(actor: SessionAccount, projectId: string) {
    await requireActiveMember(actor);
    const { project, role } = await this.requireRead(actor, projectId);
    if (!role) throw new ForbiddenException('not a project participant');
    if (project.status !== 'active') throw new ConflictException('project is not active');
    return { project, role };
  }

  /** Current participant regardless of project status (for post-completion handover). */
  async requireActiveParticipant(actor: SessionAccount, projectId: string) {
    await requireActiveMember(actor);
    const project = await this.projectOrThrow(projectId);
    const role = await this.isParticipant(actor.id, projectId);
    if (!role) throw new ForbiddenException('not a project participant');
    return { project, role };
  }

  /**
   * Read contract for other contexts: project ids the actor may read.
   * Internal projects only count for currently active participants.
   */
  async readableProjectIds(actor: SessionAccount): Promise<string[]> {
    const { active } = await readContext(actor);
    const r = await pool.query(
      `SELECT p.id FROM projects p
        WHERE p.mode = 'public'
           OR ($2::boolean AND EXISTS (
                SELECT 1 FROM project_participants pp
                 WHERE pp.project_id = p.id AND pp.account_id = $1
              ))`,
      [actor.id, active],
    );
    return r.rows.map((x: any) => x.id);
  }

  /** Read contract: titles for the given project ids. */
  async projectTitles(ids: string[]): Promise<Record<string, string>> {
    if (ids.length === 0) return {};
    const r = await pool.query('SELECT id, title FROM projects WHERE id = ANY($1::uuid[])', [
      ids,
    ]);
    const map: Record<string, string> = {};
    for (const row of r.rows) map[row.id] = row.title;
    return map;
  }

  /**
   * Transaction contract for cross-context writes that touch project-owned
   * state: share-lock the project row and verify it is still active.
   */
  async lockActiveProject(
    c: { query: (text: string, values?: any[]) => Promise<any> },
    projectId: string,
  ) {
    const r = await c.query('SELECT status FROM projects WHERE id = $1 FOR SHARE', [projectId]);
    if ((r.rowCount ?? 0) === 0) throw new NotFoundException('project not found');
    if (r.rows[0].status !== 'active') throw new ConflictException('project is not active');
  }

  /**
   * Transaction contract for project writes: lock the project aggregate,
   * re-check status and participation inside the transaction, then run the
   * command. Prevents writes from landing after a concurrent completion.
   */
  async withLockedProject<T>(
    actor: SessionAccount,
    projectId: string,
    fn: (c: any, project: any, role: string) => Promise<T>,
  ): Promise<T> {
    await requireActiveMember(actor);
    return withTx(async (c) => {
      const p = await c.query('SELECT * FROM projects WHERE id = $1 FOR UPDATE', [projectId]);
      if (p.rowCount === 0) throw new NotFoundException('project not found');
      const project = p.rows[0];
      if (project.status !== 'active') throw new ConflictException('project is not active');

      const part = await c.query(
        'SELECT role FROM project_participants WHERE project_id = $1 AND account_id = $2',
        [projectId, actor.id],
      );
      if (part.rowCount === 0) throw new ForbiddenException('not a project participant');

      return fn(c, project, part.rows[0].role);
    });
  }
}

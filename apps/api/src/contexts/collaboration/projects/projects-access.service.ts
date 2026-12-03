import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { pool } from '../../../platform/db';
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
}

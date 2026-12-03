import { ForbiddenException, Injectable } from '@nestjs/common';
import { pool } from '../../../platform/db';
import { readContext } from '../../membership/access';
import type { SessionAccount } from '../../../platform/session-account';
import { ConnectionsService } from '../../social/connections/connections.service';
import { ProjectsAccessService } from '../projects/projects-access.service';

@Injectable()
export class ScheduleService {
  constructor(
    private readonly connections: ConnectionsService,
    private readonly projects: ProjectsAccessService,
  ) {}

  async me(actor: SessionAccount) {
    await readContext(actor);
    if (actor.kind === 'observer') throw new ForbiddenException('observers have no personal schedule');

    // Tasks inherit their project's read rules: a former participant's
    // internal project tasks must not appear just because they were assigned.
    const readable = await this.projects.readableProjectIds(actor);
    const [slots, tasks] = await Promise.all([
      this.connections.upcomingScheduled(actor.id),
      this.upcomingTasks(actor.id, readable),
    ]);

    const items = [
      ...slots.map((slot) => ({
        type: 'connection',
        id: `slot:${slot.id}`,
        connectionId: slot.connectionId,
        title: slot.title,
        at: slot.startsAt,
        meta: `与 ${slot.counterpart} · ${slot.minutes} 分钟`,
      })),
      ...tasks.map((task) => ({
        type: 'task',
        id: `task:${task.id}`,
        projectId: task.project_id,
        title: task.title,
        at: task.due_date,
        meta: `${task.project_title} · ${task.status}`,
      })),
    ].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

    return items;
  }

  private async upcomingTasks(accountId: string, readableProjectIds: string[]) {
    if (readableProjectIds.length === 0) return [];
    const r = await pool.query(
      `SELECT t.id, t.title, t.status, t.due_date, p.id AS project_id, p.title AS project_title
         FROM tasks t JOIN projects p ON p.id = t.project_id
        WHERE t.assignee_id = $1
          AND t.due_date IS NOT NULL
          AND t.status <> 'done'
          AND t.project_id = ANY($2::uuid[])
        ORDER BY t.due_date
        LIMIT 50`,
      [accountId, readableProjectIds],
    );
    return r.rows;
  }
}

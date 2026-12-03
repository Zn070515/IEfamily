import { ForbiddenException, Injectable } from '@nestjs/common';
import { pool } from '../../../platform/db';
import { readContext } from '../../membership/access';
import type { SessionAccount } from '../../../platform/session-account';
import { ConnectionsService } from '../../social/connections/connections.service';

@Injectable()
export class ScheduleService {
  constructor(private readonly connections: ConnectionsService) {}

  async me(actor: SessionAccount) {
    await readContext(actor);
    if (actor.kind === 'observer') throw new ForbiddenException('observers have no personal schedule');

    const [slots, tasks] = await Promise.all([
      this.connections.upcomingScheduled(actor.id),
      this.upcomingTasks(actor.id),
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

  private async upcomingTasks(accountId: string) {
    const r = await pool.query(
      `SELECT t.id, t.title, t.status, t.due_date, p.id AS project_id, p.title AS project_title
         FROM tasks t JOIN projects p ON p.id = t.project_id
        WHERE t.assignee_id = $1 AND t.due_date IS NOT NULL AND t.status <> 'done'
        ORDER BY t.due_date
        LIMIT 50`,
      [accountId],
    );
    return r.rows;
  }
}

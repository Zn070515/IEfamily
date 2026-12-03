import { Injectable } from '@nestjs/common';
import type { SessionAccount } from '../../../platform/session-account';
import { readContext } from '../../membership/access';
import { ConnectionsService } from '../../social/connections/connections.service';
import { HeritageService } from '../../knowledge/heritage/heritage.service';
import { OpenTasksService } from '../../collaboration/projects/open-tasks.service';

/** `date` columns arrive as Date at server-local midnight; compare by calendar day. */
function dateOnly(value: Date | string) {
  if (value instanceof Date) {
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(
      value.getDate(),
    ).padStart(2, '0')}`;
  }
  return String(value).slice(0, 10);
}

type InboxItem = {
  type: 'connection-invite' | 'slot-proposal' | 'task' | 'handover';
  id: string;
  title: string;
  detail: string;
  at: Date | string;
  priority: number;
  connectionId?: string;
  projectId?: string;
  handoverId?: string;
  overdue?: boolean;
};

/**
 * Aggregation entry point (B-X-04). It owns no state: every item is read from
 * its source context and links back to the owning business entry.
 */
@Injectable()
export class InboxService {
  constructor(
    private readonly connections: ConnectionsService,
    private readonly heritage: HeritageService,
    private readonly tasks: OpenTasksService,
  ) {}

  async me(actor: SessionAccount) {
    if (actor.kind === 'observer') return { total: 0, items: [] };

    const { active } = await readContext(actor);
    const [invitations, proposals, handovers, tasks] = await Promise.all([
      this.connections.pendingInvitations(actor.id),
      this.connections.pendingProposals(actor.id),
      active ? this.heritage.incomingHandovers(actor.id) : Promise.resolve([]),
      active ? this.tasks.dueSoon(actor.id) : Promise.resolve([]),
    ]);

    const today = dateOnly(new Date());
    const items: InboxItem[] = [
      ...invitations.map((x) => ({
        type: 'connection-invite' as const,
        id: `invite:${x.id}`,
        title: '传帮带邀请待回应',
        detail: `${x.fromName}：${x.topic}`,
        at: x.createdAt,
        priority: 0,
        connectionId: x.id,
      })),
      ...proposals.map((x) => ({
        type: 'slot-proposal' as const,
        id: `slot:${x.id}`,
        title: '时间待确认',
        detail: `${x.proposerName} 提议交流时间：${x.topic}`,
        at: x.startsAt,
        priority: 2,
        connectionId: x.connectionId,
      })),
      ...tasks.map((x) => {
        const dueDate = dateOnly(x.dueDate);
        const overdue = dueDate < today;
        return {
          type: 'task' as const,
          id: `task:${x.id}`,
          title: x.title,
          detail: `${x.projectTitle} · 截止 ${dueDate}`,
          at: x.dueDate,
          priority: overdue ? 1 : 3,
          overdue,
          projectId: x.projectId,
        };
      }),
      ...handovers.map((x) => ({
        type: 'handover' as const,
        id: `handover:${x.id}`,
        title: '部门收到新的传承交接包',
        detail: `${x.projectTitle}：${x.summary}`,
        at: x.createdAt,
        priority: 4,
        handoverId: x.id,
      })),
    ].sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      return new Date(a.at).getTime() - new Date(b.at).getTime();
    });

    return { total: items.length, items };
  }
}

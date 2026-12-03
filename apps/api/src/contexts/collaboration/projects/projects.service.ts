import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { pool, withTx } from '../../../platform/db';
import { SessionAccount } from '../../../platform/session-account';
import { writeAudit } from '../../../platform/audit';
import { readContext, requireActiveMember } from '../../membership/access';

async function projectById(id: string) {
  const r = await pool.query('SELECT * FROM projects WHERE id = $1', [id]);
  return r.rows[0] || null;
}

async function participantRole(projectId: string, accountId: string): Promise<string | null> {
  const r = await pool.query(
    'SELECT role FROM project_participants WHERE project_id = $1 AND account_id = $2',
    [projectId, accountId],
  );
  return r.rows[0]?.role || null;
}

async function requireParticipant(actor: SessionAccount, projectId: string) {
  const role = await participantRole(projectId, actor.id);
  if (!role) throw new ForbiddenException('not a project participant');
  return role;
}

async function requireActiveActor(actor: SessionAccount) {
  await requireActiveMember(actor);
}

/** Work-side writes require a current membership, not just project participation. */
async function requireActiveParticipant(actor: SessionAccount, projectId: string) {
  await requireActiveActor(actor);
  return requireParticipant(actor, projectId);
}

async function dependencyCycle(taskId: string, dependsOnId: string): Promise<boolean> {
  let current: string | null = dependsOnId;
  const seen = new Set<string>();
  while (current) {
    if (current === taskId) return true;
    if (seen.has(current)) return true;
    seen.add(current);
    const r: any = await pool.query('SELECT depends_on FROM tasks WHERE id = $1', [current]);
    current = r.rows[0]?.depends_on || null;
  }
  return false;
}

@Injectable()
export class ProjectsService {
  async list(actor: SessionAccount) {
    const { active } = await readContext(actor);
    const r = await pool.query(
      `SELECT p.id, p.title, p.mode, p.status, p.created_at,
              (SELECT count(*)::int FROM project_participants pp WHERE pp.project_id = p.id) AS participant_count,
              (SELECT count(*)::int FROM tasks t WHERE t.project_id = p.id) AS task_count,
              (SELECT count(*)::int FROM tasks t WHERE t.project_id = p.id AND t.status = 'done') AS done_count,
              EXISTS(SELECT 1 FROM project_participants pp WHERE pp.project_id = p.id AND pp.account_id = $1) AS is_participant
         FROM projects p
        WHERE p.mode = 'public'
           OR ($2::boolean AND EXISTS(
                SELECT 1 FROM project_participants pp
                 WHERE pp.project_id = p.id AND pp.account_id = $1
              ))
        ORDER BY p.created_at DESC`,
      [actor.id, active],
    );
    return r.rows.map((x) => ({
      id: x.id,
      title: x.title,
      mode: x.mode,
      status: x.status,
      createdAt: x.created_at,
      participantCount: x.participant_count,
      taskCount: x.task_count,
      doneCount: x.done_count,
      isParticipant: x.is_participant,
    }));
  }

  async detail(actor: SessionAccount, projectId: string) {
    const { active } = await readContext(actor);
    const project = await projectById(projectId);
    if (!project) throw new NotFoundException('project not found');

    const role = await participantRole(projectId, actor.id);
    if (project.mode === 'internal' && (!role || !active)) {
      throw new ForbiddenException('internal project');
    }

    const participants = await pool.query(
      `SELECT pp.account_id, pp.role, a.display_name
         FROM project_participants pp JOIN accounts a ON a.id = pp.account_id
        WHERE pp.project_id = $1 ORDER BY pp.role, a.display_name`,
      [projectId],
    );
    const tasks = await pool.query(
      `SELECT t.id, t.title, t.status, t.due_date, t.depends_on, t.assignee_id, a.display_name AS assignee_name
         FROM tasks t LEFT JOIN accounts a ON a.id = t.assignee_id
        WHERE t.project_id = $1 ORDER BY t.created_at`,
      [projectId],
    );

    return {
      id: project.id,
      title: project.title,
      description: project.description,
      mode: project.mode,
      status: project.status,
      retrospective: project.retrospective,
      createdAt: project.created_at,
      completedAt: project.completed_at,
      participants: participants.rows.map((x) => ({
        id: x.account_id,
        displayName: x.display_name,
        role: x.role,
      })),
      tasks: tasks.rows.map((x) => ({
        id: x.id,
        title: x.title,
        status: x.status,
        dueDate: x.due_date,
        dependsOn: x.depends_on,
        assigneeId: x.assignee_id,
        assigneeName: x.assignee_name,
      })),
      canWrite: active && Boolean(role) && project.status === 'active',
      canManage: active && role === 'owner' && project.status === 'active',
    };
  }

  async create(
    actor: SessionAccount,
    input: { title: string; description: string; mode: 'public' | 'internal' },
  ) {
    await requireActiveActor(actor);
    return withTx(async (c) => {
      const p = await c.query(
        `INSERT INTO projects (title, description, mode, created_by)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [input.title, input.description, input.mode, actor.id],
      );
      await c.query(
        `INSERT INTO project_participants (project_id, account_id, role, added_by)
         VALUES ($1, $2, 'owner', $2)`,
        [p.rows[0].id, actor.id],
      );
      await writeAudit(
        actor.id,
        'PROJECT_CREATED',
        'project',
        p.rows[0].id,
        { mode: input.mode },
        c,
      );
      return { id: p.rows[0].id };
    });
  }

  async addParticipant(actor: SessionAccount, projectId: string, accountId: string) {
    const project = await projectById(projectId);
    if (!project) throw new NotFoundException('project not found');
    if (project.status !== 'active') throw new ConflictException('project is not active');

    const role = await requireActiveParticipant(actor, projectId);
    if (role !== 'owner') throw new ForbiddenException('only the owner can add participants');

    const target = await pool.query(
      `SELECT 1 FROM memberships WHERE account_id = $1 AND status = 'active'
          AND (ends_at IS NULL OR ends_at > now()) LIMIT 1`,
      [accountId],
    );
    if (target.rowCount === 0) throw new ConflictException('target is not an active member');

    const inserted = await pool.query(
      `INSERT INTO project_participants (project_id, account_id, role, added_by)
       SELECT $1, $2, 'member', $3 FROM projects WHERE id = $1 AND status = 'active'
       ON CONFLICT (project_id, account_id) DO NOTHING
       RETURNING account_id`,
      [projectId, accountId, actor.id],
    );
    if (inserted.rowCount === 0) {
      const exists = await pool.query(
        'SELECT 1 FROM project_participants WHERE project_id = $1 AND account_id = $2',
        [projectId, accountId],
      );
      if (exists.rowCount === 0) throw new ConflictException('project is not active');
    }
    await writeAudit(actor.id, 'PROJECT_PARTICIPANT_ADDED', 'project', projectId, { accountId });
    return this.detail(actor, projectId);
  }

  async createTask(
    actor: SessionAccount,
    projectId: string,
    input: {
      title: string;
      assigneeId?: string | null;
      dueDate?: string | null;
      dependsOn?: string | null;
    },
  ) {
    const project = await projectById(projectId);
    if (!project) throw new NotFoundException('project not found');
    if (project.status !== 'active') throw new ConflictException('project is not active');
    await requireActiveParticipant(actor, projectId);

    if (input.assigneeId) {
      const role = await participantRole(projectId, input.assigneeId);
      if (!role) throw new ConflictException('assignee is not a participant');
    }
    if (input.dependsOn) {
      const dep = await pool.query('SELECT project_id FROM tasks WHERE id = $1', [
        input.dependsOn,
      ]);
      if (dep.rowCount === 0 || dep.rows[0].project_id !== projectId) {
        throw new ConflictException('dependency must belong to the same project');
      }
    }

    const r = await pool.query(
      `INSERT INTO tasks (project_id, title, assignee_id, due_date, depends_on, created_by)
       SELECT $1, $2, $3, $4, $5, $6 FROM projects
        WHERE id = $1 AND status = 'active'
       RETURNING id`,
      [
        projectId,
        input.title,
        input.assigneeId || null,
        input.dueDate || null,
        input.dependsOn || null,
        actor.id,
      ],
    );
    if (r.rowCount === 0) throw new ConflictException('project is not active');
    await writeAudit(actor.id, 'TASK_CREATED', 'task', r.rows[0].id, { projectId });
    return { id: r.rows[0].id };
  }

  async updateTask(
    actor: SessionAccount,
    projectId: string,
    taskId: string,
    input: {
      title?: string;
      status?: 'todo' | 'doing' | 'done';
      assigneeId?: string | null;
      dueDate?: string | null;
      dependsOn?: string | null;
    },
  ) {
    const project = await projectById(projectId);
    if (!project) throw new NotFoundException('project not found');
    if (project.status !== 'active') throw new ConflictException('project is not active');
    await requireActiveParticipant(actor, projectId);

    const existing = await pool.query(
      'SELECT id, project_id FROM tasks WHERE id = $1 AND project_id = $2',
      [taskId, projectId],
    );
    if (existing.rowCount === 0) throw new NotFoundException('task not found');

    if (input.assigneeId) {
      const role = await participantRole(projectId, input.assigneeId);
      if (!role) throw new ConflictException('assignee is not a participant');
    }
    if (input.dependsOn) {
      const dep = await pool.query('SELECT project_id FROM tasks WHERE id = $1', [
        input.dependsOn,
      ]);
      if (dep.rowCount === 0 || dep.rows[0].project_id !== projectId) {
        throw new ConflictException('dependency must belong to the same project');
      }
      if (await dependencyCycle(taskId, input.dependsOn)) {
        throw new ConflictException('dependency cycle');
      }
    }

    const updated = await pool.query(
      `UPDATE tasks SET
         title = COALESCE($3, title),
         status = COALESCE($4, status),
         assignee_id = CASE WHEN $5::boolean THEN $6 ELSE assignee_id END,
         due_date = CASE WHEN $7::boolean THEN $8 ELSE due_date END,
         depends_on = CASE WHEN $9::boolean THEN $10 ELSE depends_on END,
         updated_at = now()
       WHERE id = $1 AND project_id = $2
         AND EXISTS (SELECT 1 FROM projects p WHERE p.id = $2 AND p.status = 'active')
       RETURNING id`,
      [
        taskId,
        projectId,
        input.title || null,
        input.status || null,
        Object.prototype.hasOwnProperty.call(input, 'assigneeId'),
        input.assigneeId || null,
        Object.prototype.hasOwnProperty.call(input, 'dueDate'),
        input.dueDate || null,
        Object.prototype.hasOwnProperty.call(input, 'dependsOn'),
        input.dependsOn || null,
      ],
    );
    if (updated.rowCount === 0) throw new ConflictException('project is not active');
    await writeAudit(actor.id, 'TASK_UPDATED', 'task', taskId, { projectId });
    return this.detail(actor, projectId);
  }

  async complete(actor: SessionAccount, projectId: string) {
    const project = await projectById(projectId);
    if (!project) throw new NotFoundException('project not found');
    if (project.status !== 'active') throw new ConflictException('project is not active');
    await requireActiveParticipant(actor, projectId);

    const r = await pool.query(
      `UPDATE projects SET status = 'completed', completed_at = now()
        WHERE id = $1 AND status = 'active' RETURNING id`,
      [projectId],
    );
    if (r.rowCount === 0) throw new ConflictException('project changed concurrently');
    await writeAudit(actor.id, 'PROJECT_COMPLETED', 'project', projectId);
    return this.detail(actor, projectId);
  }

  async setRetrospective(actor: SessionAccount, projectId: string, text: string) {
    const project = await projectById(projectId);
    if (!project) throw new NotFoundException('project not found');
    await requireActiveParticipant(actor, projectId);

    await pool.query('UPDATE projects SET retrospective = $2 WHERE id = $1', [projectId, text]);
    await writeAudit(actor.id, 'PROJECT_RETROSPECTIVE_SET', 'project', projectId);
    return this.detail(actor, projectId);
  }
}

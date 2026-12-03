import { Injectable } from '@nestjs/common';
import { pool } from '../../../platform/db';

export type OpenTask = {
  id: string;
  title: string;
  status: string;
  dueDate: string;
  projectId: string;
  projectTitle: string;
};

/**
 * Read contract for aggregation entry points (Inbox). Tasks stay owned by
 * Collaboration; consumers never write task state through this service.
 */
@Injectable()
export class OpenTasksService {
  async dueSoon(accountId: string, days = 7): Promise<OpenTask[]> {
    const r = await pool.query(
      `SELECT t.id, t.title, t.status, t.due_date, p.id AS project_id, p.title AS project_title
         FROM tasks t JOIN projects p ON p.id = t.project_id
        WHERE t.assignee_id = $1
          AND t.status <> 'done'
          AND t.due_date IS NOT NULL
          AND t.due_date <= current_date + $2::int
        ORDER BY t.due_date
        LIMIT 50`,
      [accountId, days],
    );
    return r.rows.map((x) => ({
      id: x.id,
      title: x.title,
      status: x.status,
      dueDate: x.due_date,
      projectId: x.project_id,
      projectTitle: x.project_title,
    }));
  }
}

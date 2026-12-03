import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { activeMembership, pool, withTx } from './db';

type RegisterBody = { name: string; deptId: string };
type VerifyBody = { verifierId: string };

@Controller()
export class AppController {
  @Get('healthz')
  health() {
    return { ok: true };
  }

  /** Spike-only: wipe all data. */
  @Post('admin/reset')
  async reset() {
    await pool.query('TRUNCATE work_items, memberships, accounts, departments CASCADE');
    return { ok: true };
  }

  @Post('admin/departments')
  async createDepartment(@Body() body: { id: string; name: string }) {
    if (!body?.id || !body?.name) throw new BadRequestException('id and name required');
    await pool.query(
      'INSERT INTO departments (id, name) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING',
      [body.id, body.name],
    );
    return { ok: true };
  }

  /** Spike-only: create an already-active member (simulates history import). */
  @Post('admin/active-member')
  async createActiveMember(@Body() body: { name: string; deptId: string }) {
    if (!body?.name || !body?.deptId) throw new BadRequestException('name and deptId required');
    const dept = await pool.query('SELECT id FROM departments WHERE id = $1', [body.deptId]);
    if (dept.rowCount === 0) throw new NotFoundException('department not found');
    return withTx(async (c) => {
      const account = await c.query(
        'INSERT INTO accounts (name, dept_id) VALUES ($1, $2) RETURNING id',
        [body.name, body.deptId],
      );
      const accountId = account.rows[0].id;
      await c.query(
        `INSERT INTO memberships (account_id, dept_id, status, started_at, verified_by)
         VALUES ($1, $2, 'active', now(), NULL)`,
        [accountId, body.deptId],
      );
      return { accountId, deptId: body.deptId, status: 'active' };
    });
  }

  /** Self registration: creates a pending membership, grants nothing. */
  @Post('accounts')
  async register(@Body() body: RegisterBody) {
    if (!body?.name || !body?.deptId) throw new BadRequestException('name and deptId required');
    const dept = await pool.query('SELECT id FROM departments WHERE id = $1', [body.deptId]);
    if (dept.rowCount === 0) throw new NotFoundException('department not found');
    return withTx(async (c) => {
      const account = await c.query(
        'INSERT INTO accounts (name, dept_id) VALUES ($1, $2) RETURNING id',
        [body.name, body.deptId],
      );
      const accountId = account.rows[0].id;
      await c.query(
        `INSERT INTO memberships (account_id, dept_id, status)
         VALUES ($1, $2, 'pending')`,
        [accountId, body.deptId],
      );
      return { accountId, deptId: body.deptId, status: 'pending' };
    });
  }

  /** Single-person verification by any active member of the same department. */
  @Post('accounts/:id/verify')
  async verify(@Param('id') accountId: string, @Body() body: VerifyBody) {
    if (!body?.verifierId) throw new BadRequestException('verifierId required');

    const target = await pool.query(
      `SELECT m.id AS membership_id, m.dept_id, m.status
         FROM memberships m WHERE m.account_id = $1 LIMIT 1`,
      [accountId],
    );
    if (target.rowCount === 0) throw new NotFoundException('account not found');
    if (target.rows[0].status === 'active') {
      // Idempotency guard: surface as a conflict, never double-activate.
      throw new ConflictException('membership already active');
    }
    if (target.rows[0].status === 'ended') {
      throw new ConflictException('membership ended');
    }

    const verifier = await activeMembership(body.verifierId);
    if (!verifier) throw new ForbiddenException('verifier is not an active member');
    if (verifier.dept_id !== target.rows[0].dept_id) {
      throw new ForbiddenException('cross-department verification is not allowed');
    }

    try {
      const updated = await pool.query(
        `UPDATE memberships
            SET status = 'active', verified_by = $2, started_at = now()
          WHERE id = $1 AND status = 'pending'
          RETURNING id, account_id, dept_id, status`,
        [target.rows[0].membership_id, body.verifierId],
      );
      if (updated.rowCount === 0) throw new ConflictException('membership changed concurrently');
      return updated.rows[0];
    } catch (e: any) {
      if (e?.code === '23505') throw new ConflictException('duplicate active membership');
      throw e;
    }
  }

  /** End a membership (simulates backend end-date processing). */
  @Post('accounts/:id/end')
  async end(@Param('id') accountId: string, @Body() body: { actorId: string }) {
    if (!body?.actorId) throw new BadRequestException('actorId required');
    const actor = await activeMembership(body.actorId);
    if (!actor) throw new ForbiddenException('actor is not an active member');

    const target = await pool.query(
      `SELECT id, dept_id, status FROM memberships WHERE account_id = $1 LIMIT 1`,
      [accountId],
    );
    if (target.rowCount === 0) throw new NotFoundException('account not found');
    if (actor.dept_id !== target.rows[0].dept_id) {
      throw new ForbiddenException('cross-department end is not allowed');
    }
    if (target.rows[0].status !== 'active') throw new ConflictException('membership not active');

    const r = await pool.query(
      `UPDATE memberships SET status = 'ended', ended_at = now()
        WHERE id = $1 AND status = 'active' RETURNING id, status`,
      [target.rows[0].id],
    );
    if (r.rowCount === 0) throw new ConflictException('membership changed concurrently');
    return r.rows[0];
  }

  /** Authorized view: pending accounts see nothing; other departments see a public subset. */
  @Get('accounts/:id')
  async view(@Param('id') accountId: string, @Query('viewerId') viewerId: string) {
    const viewer = await activeMembership(viewerId);
    if (!viewer) throw new ForbiddenException('viewer is not an active member');

    const r = await pool.query(
      `SELECT a.id, a.name, a.dept_id, m.status, m.started_at, m.ended_at
         FROM accounts a JOIN memberships m ON m.account_id = a.id
        WHERE a.id = $1`,
      [accountId],
    );
    if (r.rowCount === 0) throw new NotFoundException('account not found');
    const row = r.rows[0];

    if (viewer.dept_id !== row.dept_id) {
      return { id: row.id, name: row.name, deptId: row.dept_id };
    }
    return {
      id: row.id,
      name: row.name,
      deptId: row.dept_id,
      status: row.status,
      startedAt: row.started_at,
      endedAt: row.ended_at,
    };
  }

  /** Write department work: active members of that department only. */
  @Post('work/:deptId')
  async createWork(
    @Param('deptId') deptId: string,
    @Body() body: { viewerId: string; title: string },
  ) {
    if (!body?.viewerId || !body?.title) {
      throw new BadRequestException('viewerId and title required');
    }
    const viewer = await activeMembership(body.viewerId);
    if (!viewer) throw new ForbiddenException('viewer is not an active member');
    if (viewer.dept_id !== deptId) {
      throw new ForbiddenException('cross-department work write is not allowed');
    }
    const r = await pool.query(
      `INSERT INTO work_items (dept_id, title, created_by) VALUES ($1, $2, $3)
       RETURNING id, dept_id, title, created_by, created_at`,
      [deptId, body.title, body.viewerId],
    );
    return r.rows[0];
  }

  /** Read department work: any active member; other departments read-only. */
  @Get('work/:deptId')
  async listWork(@Param('deptId') deptId: string, @Query('viewerId') viewerId: string) {
    const viewer = await activeMembership(viewerId);
    if (!viewer) throw new ForbiddenException('viewer is not an active member');
    const r = await pool.query(
      `SELECT id, dept_id, title, created_by, created_at
         FROM work_items WHERE dept_id = $1 ORDER BY created_at`,
      [deptId],
    );
    return { readOnly: viewer.dept_id !== deptId, items: r.rows };
  }
}

import { Body, Controller, Get, Post, UnauthorizedException } from '@nestjs/common';
import { z } from 'zod';
import { pool } from '../db';
import { hashPassword, verifyPassword } from './password';
import { signSession } from './session.service';
import { Public } from './public.decorator';
import { Current } from './current.decorator';
import { writeAudit } from '../audit';

const LoginBody = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

const PasswordBody = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(6).max(128),
});

@Controller()
export class AuthController {
  @Public()
  @Post('auth/login')
  async login(@Body() body: unknown) {
    const parsed = LoginBody.safeParse(body);
    if (!parsed.success) throw new UnauthorizedException('bad credentials');

    const r = await pool.query(
      `SELECT id, username, password_hash, kind, display_name, department_code
         FROM accounts WHERE username = $1`,
      [parsed.data.username],
    );
    const row = r.rows[0];
    if (!row || !verifyPassword(parsed.data.password, row.password_hash)) {
      throw new UnauthorizedException('bad credentials');
    }

    const token = await signSession({ sub: row.id, kind: row.kind });
    return {
      token,
      account: {
        id: row.id,
        username: row.username,
        displayName: row.display_name,
        kind: row.kind,
        departmentCode: row.department_code,
      },
    };
  }

  @Post('auth/password')
  async changePassword(@Current() account: any, @Body() body: unknown) {
    const parsed = PasswordBody.parse(body);

    const r = await pool.query('SELECT password_hash FROM accounts WHERE id = $1', [account.id]);
    if (!r.rows[0] || !verifyPassword(parsed.currentPassword, r.rows[0].password_hash)) {
      throw new UnauthorizedException('current password is incorrect');
    }

    await pool.query('UPDATE accounts SET password_hash = $2 WHERE id = $1', [
      account.id,
      hashPassword(parsed.newPassword),
    ]);
    await writeAudit(account.id, 'PASSWORD_CHANGED', 'account', account.id);
    return { ok: true };
  }

  @Get('me')
  async me(@Current() account: any) {
    const m = await pool.query(
      `SELECT a.title, m.department_code, m.status, m.ends_at
         FROM accounts a
         LEFT JOIN memberships m ON m.account_id = a.id
        WHERE a.id = $1
        ORDER BY m.created_at DESC LIMIT 1`,
      [account.id],
    );
    const row = m.rows[0];
    return {
      id: account.id,
      username: account.username,
      displayName: account.displayName,
      title: row?.title || null,
      kind: account.kind,
      departmentCode: account.departmentCode,
      membership: row
        ? { departmentCode: row.department_code, status: row.status, endsAt: row.ends_at }
        : null,
    };
  }
}

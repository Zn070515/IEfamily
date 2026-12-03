import { Body, Controller, Get, Post, UnauthorizedException } from '@nestjs/common';
import { z } from 'zod';
import { pool } from '../db';
import { verifyPassword } from './password';
import { signSession } from './session.service';
import { Public } from './public.decorator';
import { Current } from './current.decorator';

const LoginBody = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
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

  @Get('me')
  async me(@Current() account: any) {
    const m = await pool.query(
      `SELECT department_code, status, ends_at
         FROM memberships WHERE account_id = $1
        ORDER BY created_at DESC LIMIT 1`,
      [account.id],
    );
    const row = m.rows[0];
    return {
      id: account.id,
      username: account.username,
      displayName: account.displayName,
      kind: account.kind,
      departmentCode: account.departmentCode,
      membership: row
        ? { departmentCode: row.department_code, status: row.status, endsAt: row.ends_at }
        : null,
    };
  }
}

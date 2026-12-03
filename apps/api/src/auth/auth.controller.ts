import {
  Body,
  ConflictException,
  Controller,
  Get,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { z } from 'zod';
import { pool } from '../db';
import { hashPassword, verifyPassword } from './password';
import { signSession } from './session.service';
import { Public } from './public.decorator';
import { Current } from './current.decorator';
import { writeAudit } from '../audit';
import { exchangeCode } from './wechat.client';

const LoginBody = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

const PasswordBody = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(6).max(128),
});

const WechatBody = z.object({
  code: z.string().min(1),
  username: z.string().min(1).optional(),
  password: z.string().min(1).optional(),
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

  @Public()
  @Post('auth/wechat')
  async wechatLogin(@Body() body: unknown) {
    const parsed = WechatBody.parse(body);
    const openid = await exchangeCode(parsed.code);

    const bound = await pool.query('SELECT account_id FROM account_openids WHERE openid = $1', [
      openid,
    ]);

    let accountId: string;

    if ((bound.rowCount ?? 0) > 0) {
      accountId = bound.rows[0].account_id;
    } else {
      if (!parsed.username || !parsed.password) {
        return { bound: false };
      }

      const r = await pool.query(
        `SELECT id, password_hash FROM accounts WHERE username = $1`,
        [parsed.username],
      );
      const row = r.rows[0];
      if (!row || !verifyPassword(parsed.password, row.password_hash)) {
        throw new UnauthorizedException('bad credentials');
      }

      const other = await pool.query(
        'SELECT openid FROM account_openids WHERE account_id = $1',
        [row.id],
      );
      if ((other.rowCount ?? 0) > 0 && other.rows[0].openid !== openid) {
        throw new ConflictException('account is already bound to another wechat account');
      }

      try {
        await pool.query(
          'INSERT INTO account_openids (openid, account_id) VALUES ($1, $2)',
          [openid, row.id],
        );
      } catch (e: any) {
        if (e?.code !== '23505') throw e;

        // A concurrent request may have won either unique constraint. Never issue a
        // session for a binding this request did not verify.
        const byOpenid = await pool.query(
          'SELECT account_id FROM account_openids WHERE openid = $1',
          [openid],
        );
        const byAccount = await pool.query(
          'SELECT openid FROM account_openids WHERE account_id = $1',
          [row.id],
        );
        const openidTaken =
          (byOpenid.rowCount ?? 0) > 0 && byOpenid.rows[0].account_id !== row.id;
        const accountTaken =
          (byAccount.rowCount ?? 0) > 0 && byAccount.rows[0].openid !== openid;
        if (openidTaken || accountTaken) {
          throw new ConflictException('binding conflict, please sign in again');
        }
      }
      accountId = row.id;
      await writeAudit(accountId, 'WECHAT_BOUND', 'account', accountId);
    }

    const account = await pool.query(
      `SELECT id, username, kind, display_name, department_code
         FROM accounts WHERE id = $1`,
      [accountId],
    );
    if (account.rowCount === 0) throw new UnauthorizedException('account not found');

    const acc = account.rows[0];
    const token = await signSession({ sub: acc.id, kind: acc.kind });
    return {
      bound: true,
      token,
      account: {
        id: acc.id,
        username: acc.username,
        displayName: acc.display_name,
        kind: acc.kind,
        departmentCode: acc.department_code,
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

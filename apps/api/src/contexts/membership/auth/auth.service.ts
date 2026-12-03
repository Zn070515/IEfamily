import { ConflictException, HttpException, Injectable, UnauthorizedException } from '@nestjs/common';
import { z } from 'zod';
import { pool, withTx } from '../../../platform/db';
import { hashPassword, verifyPassword } from './password';
import { signSession } from './session.service';
import { writeAudit } from '../../../platform/audit';
import { exchangeCode } from './wechat.client';
import { emitSessionRevoked } from '../../../platform/session-events';
import type { SessionAccount } from '../../../platform/session-account';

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

@Injectable()
export class AuthService {
  private readonly failures = new Map<string, { count: number; first: number }>();
  private static readonly WINDOW_MS = 10 * 60 * 1000;
  private static readonly MAX_FAILURES = 10;

  private checkThrottle(key: string, max: number = AuthService.MAX_FAILURES) {
    const now = Date.now();
    this.prune(now);
    const rec = this.failures.get(key);
    if (rec && now - rec.first < AuthService.WINDOW_MS && rec.count >= max) {
      throw new HttpException('too many attempts', 429);
    }
  }

  /**
   * Throttle by client IP + username. Keying only on the username would let
   * anyone lock a known member out with ten bad passwords from anywhere.
   */
  private loginKeys(username: string, ip: string) {
    return { account: `login:${ip}:${username}`, ip: `login-ip:${ip}` };
  }

  private recordFailure(key: string) {
    const now = Date.now();
    const current = this.failures.get(key);
    const next =
      current && now - current.first < AuthService.WINDOW_MS
        ? { count: current.count + 1, first: current.first }
        : { count: 1, first: now };
    this.failures.set(key, next);
  }

  private clearFailures(key: string) {
    this.failures.delete(key);
  }

  private prune(now: number) {
    if (this.failures.size < 5000) return;
    for (const [key, value] of this.failures) {
      if (now - value.first >= AuthService.WINDOW_MS) this.failures.delete(key);
    }
  }

  async login(body: unknown, ip = '') {
    const parsed = LoginBody.safeParse(body);
    if (!parsed.success) throw new UnauthorizedException('bad credentials');

    const keys = this.loginKeys(parsed.data.username, ip);
    this.checkThrottle(keys.account);
    this.checkThrottle(keys.ip, 50);

    const r = await pool.query(
      `SELECT id, username, password_hash, kind, display_name, department_code, token_version
         FROM accounts WHERE username = $1`,
      [parsed.data.username],
    );
    const row = r.rows[0];
    if (!row || !verifyPassword(parsed.data.password, row.password_hash)) {
      this.recordFailure(keys.account);
      this.recordFailure(keys.ip);
      throw new UnauthorizedException('bad credentials');
    }
    this.clearFailures(keys.account);

    const token = await signSession({ sub: row.id, kind: row.kind, ver: row.token_version });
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

  async me(account: SessionAccount) {
    const m = await pool.query(
      `SELECT a.username, a.display_name, a.title,
              m.department_code, m.status, m.ends_at
         FROM accounts a
         LEFT JOIN memberships m ON m.account_id = a.id
        WHERE a.id = $1
        ORDER BY m.created_at DESC LIMIT 1`,
      [account.id],
    );
    const row = m.rows[0];
    return {
      id: account.id,
      username: row?.username,
      displayName: row?.display_name,
      title: row?.title || null,
      kind: account.kind,
      departmentCode: account.departmentCode,
      membership: row?.department_code
        ? {
            departmentCode: row.department_code,
            status:
              row.status === 'active' &&
              row.ends_at &&
              new Date(row.ends_at).getTime() <= Date.now()
                ? 'ended'
                : row.status,
            endsAt: row.ends_at,
          }
        : null,
    };
  }

  async changePassword(account: SessionAccount, body: unknown) {
    const parsed = PasswordBody.parse(body);
    const throttleKey = `password:${account.id}`;
    this.checkThrottle(throttleKey);

    // Password, token_version and audit commit together. The row lock also
    // serializes two concurrent changes so the later one cannot silently
    // overwrite a password that was just set.
    let updated: { token_version: number; kind: string };
    try {
      updated = await withTx(async (c) => {
        const r = await c.query('SELECT password_hash FROM accounts WHERE id = $1 FOR UPDATE', [
          account.id,
        ]);
        if (!r.rows[0] || !verifyPassword(parsed.currentPassword, r.rows[0].password_hash)) {
          throw new UnauthorizedException('current password is incorrect');
        }
        const u = await c.query(
          `UPDATE accounts SET password_hash = $2, token_version = token_version + 1
            WHERE id = $1 RETURNING token_version, kind`,
          [account.id, hashPassword(parsed.newPassword)],
        );
        await writeAudit(account.id, 'PASSWORD_CHANGED', 'account', account.id, {}, c);
        return u.rows[0];
      });
    } catch (e) {
      if (e instanceof UnauthorizedException) this.recordFailure(throttleKey);
      throw e;
    }
    this.clearFailures(throttleKey);

    // Only after a successful commit: sockets are push-based and cannot see
    // the rolled-back transaction.
    emitSessionRevoked(account.id);
    const token = await signSession({
      sub: account.id,
      kind: updated.kind as 'member' | 'observer' | 'admin',
      ver: updated.token_version,
    });
    return { ok: true, token };
  }

  async wechatLogin(body: unknown, ip = '') {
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

      const throttleKey = `wechat:${ip}:${parsed.username}`;
      this.checkThrottle(throttleKey);
      this.checkThrottle(`wechat-ip:${ip}`, 50);

      const r = await pool.query(
        `SELECT id, password_hash FROM accounts WHERE username = $1`,
        [parsed.username],
      );
      const row = r.rows[0];
      if (!row || !verifyPassword(parsed.password, row.password_hash)) {
        this.recordFailure(throttleKey);
        this.recordFailure(`wechat-ip:${ip}`);
        throw new UnauthorizedException('bad credentials');
      }
      this.clearFailures(throttleKey);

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
      `SELECT id, username, kind, display_name, department_code, token_version
         FROM accounts WHERE id = $1`,
      [accountId],
    );
    if (account.rowCount === 0) throw new UnauthorizedException('account not found');

    const acc = account.rows[0];
    const token = await signSession({ sub: acc.id, kind: acc.kind, ver: acc.token_version });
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
}

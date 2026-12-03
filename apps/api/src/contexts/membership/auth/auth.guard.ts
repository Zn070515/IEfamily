import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC } from './public.decorator';
import { verifySession } from './session.service';
import { pool } from '../../../platform/db';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (isPublic) return true;

    const req = ctx.switchToHttp().getRequest();
    const header = String(req.headers.authorization || '');
    if (!header.startsWith('Bearer ')) throw new UnauthorizedException('missing token');

    let payload;
    try {
      payload = await verifySession(header.slice(7));
    } catch {
      throw new UnauthorizedException('invalid token');
    }

    const r = await pool.query(
      `SELECT id, username, display_name, kind, department_code, token_version
         FROM accounts WHERE id = $1`,
      [payload.sub],
    );
    if (r.rowCount === 0) throw new UnauthorizedException('account not found');

    const row = r.rows[0];
    if ((payload.ver ?? 0) !== row.token_version) {
      throw new UnauthorizedException('session revoked');
    }
    req.account = {
      id: row.id,
      username: row.username,
      displayName: row.display_name,
      kind: row.kind,
      departmentCode: row.department_code,
    };
    return true;
  }
}

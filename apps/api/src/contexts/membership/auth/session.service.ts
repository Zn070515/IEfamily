import { SignJWT, jwtVerify } from 'jose';
import { config } from '../../../platform/config';

const key = new TextEncoder().encode(config.sessionSecret);

export type SessionPayload = {
  sub: string;
  kind: 'member' | 'observer' | 'admin';
  ver: number;
};

export async function signSession(payload: SessionPayload): Promise<string> {
  return new SignJWT({ kind: payload.kind, ver: payload.ver })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime(`${config.sessionTtlSeconds}s`)
    .sign(key);
}

export async function verifySession(token: string): Promise<SessionPayload> {
  const { payload } = await jwtVerify(token, key);
  return {
    sub: String(payload.sub),
    kind: payload.kind as SessionPayload['kind'],
    ver: Number(payload.ver ?? 0),
  };
}

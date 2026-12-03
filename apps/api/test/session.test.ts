import { test, expect } from 'vitest';
import { hashPassword, verifyPassword } from '../src/contexts/membership/auth/password';
import { signSession, verifySession } from '../src/contexts/membership/auth/session.service';

test('password roundtrip and wrong password', () => {
  const h = hashPassword('correct horse');
  expect(verifyPassword('correct horse', h)).toBe(true);
  expect(verifyPassword('wrong', h)).toBe(false);
});

test('session roundtrip and tamper rejection', async () => {
  const token = await signSession({ sub: 'acc-1', kind: 'member', ver: 0 });
  const payload = await verifySession(token);
  expect(payload.sub).toBe('acc-1');
  expect(payload.kind).toBe('member');
  expect(payload.ver).toBe(0);
  await expect(verifySession(`${token}x`)).rejects.toThrow();
});

import { test, expect } from 'vitest';
import { UnauthorizedException } from '@nestjs/common';

process.env.WECHAT_APP_SECRET = 'test-secret';
process.env.WECHAT_TIMEOUT_MS = '30';

const { exchangeCode } = await import('../src/contexts/membership/auth/wechat.client');

test('a hanging wechat endpoint times out instead of pinning the worker', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = ((_url: string, opts: any) =>
    new Promise((_resolve, reject) => {
      opts.signal.addEventListener('abort', () =>
        reject(new DOMException('aborted', 'AbortError')),
      );
    })) as any;

  try {
    await expect(exchangeCode('some-code')).rejects.toBeInstanceOf(UnauthorizedException);
  } finally {
    globalThis.fetch = original;
  }
});

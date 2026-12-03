import { test, expect } from 'vitest';
import { productionConfigIssues } from '../src/platform/config';

test('production refuses development fallback secrets', () => {
  expect(
    productionConfigIssues({
      NODE_ENV: 'production',
      SESSION_SECRET: 'dev-only-session-secret-change-me',
      ADMIN_PASSWORD: 'admin-dev-password',
    }),
  ).toEqual(['SESSION_SECRET', 'ADMIN_PASSWORD']);

  expect(
    productionConfigIssues({
      NODE_ENV: 'production',
      SESSION_SECRET: 'short',
      ADMIN_PASSWORD: 'admin-dev-password',
    }),
  ).toEqual(['SESSION_SECRET', 'ADMIN_PASSWORD']);

  expect(
    productionConfigIssues({
      NODE_ENV: 'production',
      SESSION_SECRET: 'x'.repeat(48),
      ADMIN_PASSWORD: 'a-real-preview-password',
    }),
  ).toEqual([]);

  expect(productionConfigIssues({ NODE_ENV: 'test' })).toEqual([]);
});

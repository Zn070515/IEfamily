import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    fileParallelism: false,
    env: {
      DATABASE_URL:
        process.env.DATABASE_URL || 'postgresql://ieh@127.0.0.1:55432/ieh_test',
      SESSION_SECRET: process.env.SESSION_SECRET || 'test-session-secret',
      ADMIN_PASSWORD: 'admin-dev-password',
    },
  },
});

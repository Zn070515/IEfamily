import { defineConfig } from 'vitest/config';
import swc from 'unplugin-swc';

export default defineConfig({
  plugins: [
    swc.vite({
      jsc: {
        parser: { syntax: 'typescript', decorators: true },
        transform: { legacyDecorator: true, decoratorMetadata: true },
        target: 'es2022',
      },
    }),
  ],
  test: {
    fileParallelism: false,
    env: {
      DATABASE_URL:
        process.env.DATABASE_URL || 'postgresql://ieh@127.0.0.1:55432/ieh_test',
      SESSION_SECRET: process.env.SESSION_SECRET || 'test-session-secret',
      ADMIN_PASSWORD: 'admin-dev-password',
      GAME_ANSWER_MS: '600',
      GAME_BETWEEN_ROUNDS_MS: '80',
    },
  },
});

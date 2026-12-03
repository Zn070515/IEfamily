export const config = {
  databaseUrl:
    process.env.DATABASE_URL || 'postgresql://ieh:ieh@127.0.0.1:5432/ieh',
  dbPoolMax: Number(process.env.DB_POOL_MAX || 10),
  dbStatementTimeoutMs: Number(process.env.DB_STATEMENT_TIMEOUT_MS || 30000),
  sessionSecret: process.env.SESSION_SECRET || 'dev-only-session-secret-change-me',
  sessionTtlSeconds: Number(process.env.SESSION_TTL_SECONDS || 60 * 60 * 24 * 7),
  adminUsername: process.env.ADMIN_USERNAME || 'admin',
  adminPassword: process.env.ADMIN_PASSWORD || 'admin-dev-password',
  wechatAppId: process.env.WECHAT_APPID || 'wx63cbd1b9e4a9d7ec',
  wechatAppSecret: process.env.WECHAT_APP_SECRET || '',
  wechatTimeoutMs: Number(process.env.WECHAT_TIMEOUT_MS || 5000),
  uploadDir: process.env.UPLOAD_DIR || `${process.cwd()}/data/uploads`,
  maxUploadBytes: Number(process.env.MAX_UPLOAD_BYTES || 10 * 1024 * 1024),
  projectUploadQuotaBytes: Number(
    process.env.PROJECT_UPLOAD_QUOTA_BYTES || 512 * 1024 * 1024,
  ),
  accountDailyUploadBytes: Number(
    process.env.ACCOUNT_DAILY_UPLOAD_BYTES || 256 * 1024 * 1024,
  ),
  accountDailyUploadCount: Number(process.env.ACCOUNT_DAILY_UPLOAD_COUNT || 200),
  downloadRatePerMinute: Number(process.env.DOWNLOAD_RATE_PER_MINUTE || 60),
  minFreeBytes: Number(process.env.MIN_FREE_BYTES || 512 * 1024 * 1024),
  clamavHost: process.env.CLAMAV_HOST || '',
  clamavPort: Number(process.env.CLAMAV_PORT || 3310),
  clamavRequired: process.env.CLAMAV_REQUIRED !== '0',
  registerPerHour: Number(process.env.REGISTER_PER_HOUR || 30),
};

/**
 * Production must never boot with the development fallbacks. Compose already
 * requires these values, but a bare `node dist/main.js` would otherwise sign
 * sessions with a public constant.
 */
export function productionConfigIssues(env: NodeJS.ProcessEnv): string[] {
  if (env.NODE_ENV !== 'production') return [];
  const issues: string[] = [];
  const secret = env.SESSION_SECRET || '';
  if (!secret || secret === 'dev-only-session-secret-change-me' || secret.length < 32) {
    issues.push('SESSION_SECRET');
  }
  const admin = env.ADMIN_PASSWORD || '';
  if (!admin || admin === 'admin-dev-password') issues.push('ADMIN_PASSWORD');
  return issues;
}

export function assertProductionConfig(env: NodeJS.ProcessEnv = process.env) {
  const issues = productionConfigIssues(env);
  if (issues.length > 0) {
    throw new Error(`refusing to start with insecure production config: ${issues.join(', ')}`);
  }
}

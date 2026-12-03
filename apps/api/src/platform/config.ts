export const config = {
  databaseUrl:
    process.env.DATABASE_URL || 'postgresql://ieh:ieh@127.0.0.1:5432/ieh',
  sessionSecret: process.env.SESSION_SECRET || 'dev-only-session-secret-change-me',
  sessionTtlSeconds: Number(process.env.SESSION_TTL_SECONDS || 60 * 60 * 24 * 7),
  adminUsername: process.env.ADMIN_USERNAME || 'admin',
  adminPassword: process.env.ADMIN_PASSWORD || 'admin-dev-password',
  wechatAppId: process.env.WECHAT_APPID || 'wx63cbd1b9e4a9d7ec',
  wechatAppSecret: process.env.WECHAT_APP_SECRET || '',
  uploadDir: process.env.UPLOAD_DIR || `${process.cwd()}/data/uploads`,
  maxUploadBytes: Number(process.env.MAX_UPLOAD_BYTES || 10 * 1024 * 1024),
};

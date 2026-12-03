# 信息 e 家 · IEfamily

浙江工业大学信息工程学院团学共同体平台。微信小程序 + 管理后台。

状态：工程预览 `0.4.0`（正式运营需学院授权）。版本号以仓库根 `VERSION` 为准。

## 结构

```
apps/api          NestJS + PostgreSQL，按上下文组织（platform/contexts）
apps/admin        Vue 3 管理后台
apps/miniprogram  原生微信小程序
infra             Docker Compose + Caddy 预览部署
docs              业务基线、K0 报告、ADR、计划
spikes            技术验证
```

## 运行

```bash
cd apps/api && npm install && npm run build && npm run check:boundaries && npm run check:secrets
DATABASE_URL=postgresql://ieh@127.0.0.1:5432/ieh_test npm run test:schema
DATABASE_URL=postgresql://ieh@127.0.0.1:5432/ieh_test npm run test:contracts
DATABASE_URL=postgresql://ieh@127.0.0.1:5432/ieh_test npx vitest run

cd apps/admin && npm install && npm run build
```

小程序用微信开发者工具打开 `apps/miniprogram`。部署见 `infra/compose.preview.yml`。

### 文件存储与运维

- 私有文件落在 `UPLOAD_DIR`（预览为 `ieh_uploads` 卷），下载只经 `GET /files/:id`，每次按项目重新授权。
- 上传防线：10 MB/文件、扩展名白名单 + 文件头校验、项目 512 MB 与账号 24h 256 MB/200 次配额、磁盘剩余空间下限、原子写入、0600、ClamAV 扫描（预览已启用，失败即拒绝）。
- 备份：`infra/backup.sh` 生成数据库 dump 与 uploads 包（含 sha256，保留 14 天），先在临时目录完整生成再原子发布。预览服务器 cron：04:15 备份、04:30 数据保留（审计 365 天 / 房间 30 天 / 待核验 90 天）、周日 04:45 上传校验与清理、周日 05:00 `infra/restore-check.sh` 恢复最新备份到临时库并比对行数。
- 保留脚本：`docker exec ieh-preview-api-1 node scripts/retention.mjs`；`DRY_RUN=1` 只统计。阈值用 `AUDIT_RETENTION_DAYS`、`GAME_RETENTION_DAYS`、`PENDING_RETENTION_DAYS` 调整。待核验账号若已有审计或业务引用，会整体保留并等待人工处理，避免产生无法登录/重新注册的孤儿账号。
- 运行参数：`DB_POOL_MAX`、`DB_STATEMENT_TIMEOUT_MS`、`REGISTER_PER_HOUR`；API 容器内存上限 768 MB，`/healthz` 会真实检查数据库。
- 巡检：`docker exec ieh-preview-api-1 node scripts/uploads-maintenance.mjs --verify`（完整性）；`--prune`（清理 24h 以上无引用文件）。
- 恢复演练：把最新 `db-*.dump` 恢复到临时库并比对行数；`sha256sum -c checksums-*.txt` 校验备份。2026-12-03 预览演练通过。
- 历史初始密码轮换：`cd apps/api && DRY_RUN=1 ROTATE_OLD_PASSWORD=... ROTATE_NEW_PASSWORD=... npm run rotate:password`，去掉 `DRY_RUN` 才会执行；会递增 `token_version` 吊销现有会话。

## 文档

- 业务基线：`docs/baseline/`
- 首版验收：`docs/delivery/`
- 实现证据：`docs/kickoff/2026-12-03-K0-kickoff-report.md`
- 技术决策：`docs/adr/`

## 注意

公开仓库不含真实姓名、初始密码或 AppSecret；名册与密钥只放在本地 `secrets/`、服务器环境变量。预览环境含真实现任名册（R08-04），正式上线前必须替换并清除。

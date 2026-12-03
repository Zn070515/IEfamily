# 信息 e 家 · IEfamily

浙江工业大学信息工程学院团学共同体平台。微信小程序 + 管理后台。

状态：工程预览（正式运营需学院授权）。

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
cd apps/api && npm install && npm run build && npm run check:boundaries
DATABASE_URL=postgresql://ieh@127.0.0.1:5432/ieh_test npx vitest run

cd apps/admin && npm install && npm run build
```

小程序用微信开发者工具打开 `apps/miniprogram`。部署见 `infra/compose.preview.yml`。

### 文件存储与运维

- 私有文件落在 `UPLOAD_DIR`（预览为 `ieh_uploads` 卷），下载只经 `GET /files/:id`，每次按项目重新授权。
- 上传防线：10 MB/文件、扩展名白名单 + 文件头校验、项目 512 MB 与账号 24h 256 MB/200 次配额、磁盘剩余空间下限、原子写入、0600、可选 ClamAV。
- 备份：`infra/backup.sh` 生成数据库 dump 与 uploads 包（含 sha256，保留 14 天）。建议在 ECS 上装 cron：`15 4 * * * ~/ieh-preview/infra/backup.sh >> ~/ieh-backups/backup.log 2>&1`。
- 巡检：`docker exec ieh-preview-api-1 node scripts/uploads-maintenance.mjs --verify`（完整性）；`--prune`（清理 24h 以上无引用文件）。

## 文档

- 业务基线：`docs/baseline/`
- 首版验收：`docs/delivery/`
- 实现证据：`docs/kickoff/2026-12-03-K0-kickoff-report.md`
- 技术决策：`docs/adr/`

## 注意

公开仓库不含真实姓名、初始密码或 AppSecret；名册与密钥只放在本地 `secrets/`、服务器环境变量。预览环境含真实现任名册（R08-04），正式上线前必须替换并清除。

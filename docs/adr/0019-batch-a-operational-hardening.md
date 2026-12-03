# ADR-0019：Batch A 运营韧性改造

- 状态：Accepted（预览范围）
- 日期：2026-12-03
- 关联：ADR-0015、ADR-0017、全局审查

## 决定

1. **热路径索引（迁移 020）**：`tasks(assignee_id, due_date)`（部分索引）、`project_participants(account_id)`、`memberships(account_id, created_at)`、`memory_participants(account_id)`、`audit_log(created_at)`、`handover_packages(successor_department_code)`、`work_items(department_code, created_at)`、`game_rooms(status, created_at)`。
2. **重复邀请与自邀请**：清理历史重复后加 `(from_id,to_id) WHERE status='invited'` 部分唯一索引；自邀请用 `NOT VALID` CHECK 约束新数据。服务层把 23505 映射为 409。
3. **数据库韧性**：Pool 增加 `max/idle/connection timeout` 与 `statement_timeout=30s`；监听 idle client error 防止 Postgres 重启打崩进程；迁移前取 advisory lock，避免多副本竞争。
4. **健康与资源**：`/healthz` 真实查询数据库（失败 503）；API 容器 `mem_limit 768m`、Node heap 512、healthcheck、`stop_grace_period 30s`，Caddy 等待 API 健康；日志驱动显式限制 20m×5。
5. **优雅关闭**：WebSocket 网关导出 `dispose`，SIGTERM/SIGINT 时清理计时器、终止连接。
6. **保留策略（脚本 + cron）**：`scripts/retention.mjs` 删除过期审计（默认 365 天）、结束/空房间（30 天，显式删 answers/players）、过期待核验账号（90 天，注意外键则只删 pending 行）；`DRY_RUN=1` 可预演。服务器 cron：04:15 备份、04:30 保留、周日 04:45 上传校验+清理。
7. **构建可复现**：Dockerfile 改用 `npm ci`，新增 `.dockerignore`（排除 node_modules/dist/data/test/日志）。
8. **公开注册限流**：按 IP 每小时默认 5 次（`REGISTER_PER_HOUR`），超限 429；时间提议必须晚于当前时间。

## 理由

全局审查显示权限与事务已收敛，风险集中在增长与运维：无索引的全表扫描、无界数据、单点故障静默、重启/关机行为不确定、构建依赖漂移。以上均为低风险、无业务规则争议的改造。

## 后果

- `statement_timeout` 可能中断超长查询；迁移仍在这个限制内（当前迁移均 <1s），未来大表回填需要单独连接或调高。
- 自动清理待核验账号会释放用户名；清理默认 90 天，可通过环境变量调整；有历史引用的账号只删除 pending 行。
- 审计默认保留 365 天，正式运营需按学院要求调整。
- 内存上限属于经验值，需在真实并发下复测。

## 证据

- `test/registration-limits.e2e.test.ts`、`test/retention.test.ts`、`schedule.e2e` 过去时间、`schema-invariants` 邀请唯一/自邀请
- 全量 36 个测试文件 141 个用例；边界 83 文件 / 20 迁移
- 预览：迁移 020 应用、healthz `{ok,db}`、容器 healthy、保留脚本 dry-run 与上传校验通过、cron 三条已安装

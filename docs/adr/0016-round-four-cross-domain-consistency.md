# ADR-0016：第四轮评审的跨域一致性修复

- 状态：Accepted（预览范围）
- 日期：2026-12-03
- 关联：ADR-0012（锚点）、ADR-0013（文件）、ADR-0015（安全）

## 决定

1. **文件补偿以数据库为准**：资产/版本写入与审计放入同一事务；事务外失败不再直接删除文件，而是先查 `asset_files` 是否引用该 `storage_key`，只有确认无引用才删除；数据库不可达时保留文件交给巡检清理。`getAsset` 改为 `await`，提交后的读取失败也会进入补偿逻辑。
2. **锚点归入 Discovery 并继承目标权限**：`anchors`/`anchor_links` 所有权从 Collaboration 迁到 Discovery。读取锚点时逐条校验目标：项目走 `ProjectsAccessService`，资产/交接走 Heritage，记忆走 Memory；无权限的链接连同 id、标题、数量一起隐藏。写入时同样要求目标存在且调用者可读。锚点标题与说明仍由现任成员自由填写，所有者与治理保持 U-05 未决。
3. **日程与待办继承项目权限**：Schedule 与 Inbox 的任务查询先取 `readableProjectIds(actor)`，再按项目过滤；离任者不再看到内部项目任务名称。
4. **交接包固定版本下载**：除原项目读权限外，后继部门的现任成员可下载交接包 `refs` 中列出的固定版本；未列入的版本仍拒绝。
5. **时间协调状态机**：只有 `proposed` 的时段可被非提议者确认；已有 `confirmed` 时再次确认返回 409，需另建改期流程。迁移 `019` 先清理历史重复确认，再加部分唯一索引。
6. **WebSocket 主动吊销**：新增 `platform/session-events`；密码修改后网关立即以 4401 关闭该账号的所有连接，不再等待其发送命令。
7. **跨域消费者测试**：新增 `test/read-contract.e2e.test.ts`，对内部项目在项目、日程、待办、锚点、资产、文件下载六个入口同时验证“离任即全部隐藏”。

## 仍需用户决定

- 历史初始密码轮换：已提供 `scripts/rotate-initial-password.mjs`（支持 `DRY_RUN=1`，会递增 `token_version` 吊销会话），但**未在预览执行**；轮换会改变所有体验账号的登录密码，需要明确授权。
- 完整 ResourceReadContract 接口与所有未来消费者（搜索/推荐）的适配；当前以 `ProjectsAccessService` + 各域导出方法为事实契约，由消费者测试约束一致性。

## 证据

- `test/files-compensation.e2e.test.ts`：提交后失败保留文件、审计失败回滚、提交前失败清理孤儿
- `test/anchors.e2e.test.ts`：无权限链接不可见、越权关联 403、幽灵引用 404
- `test/schedule.e2e.test.ts`：离任后任务消失、第二次确认 409
- `test/files.e2e.test.ts`：后继部门仅能下载固定版本
- `test/game-ws.e2e.test.ts`：密码修改后无需命令即关闭
- `test/read-contract.e2e.test.ts`：六入口一致性
- 运维：备份恢复演练（临时库行数一致、19 个迁移）；5×1MB 并发上传 784ms 全部 201，ClamAV 约 955 MiB / 1.37 GiB 上限

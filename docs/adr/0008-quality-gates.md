# ADR-0008 把审计问题固化为质量门禁

- 状态：Accepted
- 日期：2026-12-03
- 关联：ADR-0007、QUALITY_STRATEGY、E-15

## 背景

第一轮评审暴露的问题不是单点 bug，而是几类可复发的缺陷：离任后跨域写权未回收、并发绑定不一致、结算非原子、模块边界未落实。只修一次不够，必须把“这类问题”变成每次 CI 都会执行的检查。

## 决策

四类门禁，全部随 `CI` 运行：

### 1. 授权矩阵测试（`test/authorization-matrix.e2e.test.ts`）

用表驱动覆盖角色 × 端点：未核验、本部门现任、其他部门现任、往届、观察者。

- 行：`{ who, method, path, body, status }`。
- 断言状态码，并额外断言跨部门/往届均为 `readOnly`。
- 新增业务域时必须增加对应行，而不是只写“正常路径”测试。

### 2. 事务回滚测试（`test/games.e2e.test.ts` 中的 fault injection）

对关键事务用数据库触发器强制中途失败，验证整体回滚：

```sql
CREATE TRIGGER fail_game_score_trg BEFORE UPDATE ON game_players ...
```

断言：结算抢占被回滚、`phase` 仍为 `answering`、分数未变、可重新结算。
新增跨表事务时照此模式补一个注入失败用例。

### 3. Schema 不变量测试（`test/schema.e2e.test.ts`）

把业务约束钉在数据库层：

- 一名成员最多一条 `active` 关系（部分唯一索引）。
- 微信 `openid` 与 `account_id` 双向唯一。
- 每房间每轮每人只有一条答案（复合主键）。
- 迁移文件数量与 `schema_migrations` 记录一致。

### 4. 模块边界检查（`apps/api/scripts/check-boundaries.mjs`）

- `AppModule` 只允许 `AppController`。
- Controller 不得直接 import `db`，必须经 Service。
- 领域模块只能 import 本域文件；跨域只能通过导出服务或 allowlist 中的共享原语（`session-account`、`db`、`audit`、`config`、`access`、auth 原语）。
- 迁移文件必须按 `001`、`002`… 连续编号。

CI 顺序：`npm ci` → `build` → `check:boundaries` → `vitest run`。

## 后果

- 这类审计问题从“靠人发现”变为“CI 必红”。
- allowlist 的放宽必须通过 ADR 修改，避免边界悄悄退化。
- 仍需人工/真机验证的部分（视觉、双设备、网络异常）不在门禁内，单独列出。

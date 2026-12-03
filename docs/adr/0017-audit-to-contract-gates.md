# ADR-0017：把审计问题抽象为契约与 Schema 门禁

- 状态：Accepted（预览范围）
- 日期：2026-12-03
- 关联：ADR-0016（第四轮修复）

## 背景

第四轮问题集中在三类可复发的模式：同一业务事实经不同入口呈现时授权不一致；非事务性副作用（文件）与数据库状态在故障下分离；状态机允许非法迁移。逐条修完若不抽象，下一轮新增消费者或状态仍会重犯。

## 决定

### 1. 消费者可见性契约（`test/contracts/consumer-contract.ts`）

- 定义 `ConsumerName` 与探针表：`project`、`assets`、`file`、`handover`、`anchor`、`schedule`、`inbox`、`search`。每个探针通过真实 HTTP + 真实 token 判断“事实是否可见”，而不是只看状态码。
- `assertConsumerMatrix(fixture, token, expected)` 强制矩阵覆盖全部消费者；新增消费者只需加入探针表，所有场景自动扩展。
- `consumer-fixture.ts` 一次构造内部项目、任务、私有文件、交接包、锚点与六类账号（参与者、非参与者、待核验、观察者、后继部门、离任者），场景只切换成员状态。
- 场景矩阵：参与者全可见；非参与者/待核验/观察者全不可见；后继部门仅见交接包与固定版本文件；离任后全部不可见（含后继授权）。

### 2. Schema 不变量（`test/contracts/schema-invariants.test.ts`）

直接对数据库断言，绕过应用层：

- 每个 Connection 只能有一个 `confirmed` 时段（部分唯一索引，重复插入 23505）；非法状态值 23514。
- 锚点链接必须满足“内部引用 XOR 外部 URL”。
- 文件元数据 `bytes > 0`、文件名长度上限；并给出 `asset_versions(kind='file')` 与 `asset_files` 的配对查询，证明删除版本后能被巡检发现。

### 3. 状态机契约（`test/contracts/state-machines.test.ts`）

统一验证“非法迁移被拒绝且状态不变”：已接受交流不可重复接受、已拒绝时段不可复活且只保留一个确认、已完成项目不可新增任务、空白记忆不落库。

### 4. 故障注入（`test/contracts/fault-injection.ts`）

`withInsertFailure(table, fn)` 用触发器让指定表插入失败，表名白名单限制；用于文件补偿测试，后续可扩展到任何“数据库 + 非事务副作用”的写入路径。

### 5. CI 门禁

`package.json` 新增 `test:schema`、`test:contracts`；CI 在完整测试之前单独运行这两组，命名失败即可定位是契约还是常规回归。完整 `vitest run` 仍然保留。

## 扩展方式

- 新聚合入口：在 `CONSUMERS` 增加探针，在 `read-contract` 矩阵补充期望；不修改场景代码。
- 新状态机：在 `state-machines.test.ts` 增加“非法尝试 + 状态快照”用例。
- 新约束：优先落为迁移中的数据库约束，再在 `schema-invariants` 直接插入非法数据验证。

## 证据

- `test/contracts/*`：3 个文件 13 个用例
- 全量：33 个测试文件 132 个用例通过；边界 76 文件 / 19 迁移
- CI：`npm run test:schema`、`npm run test:contracts` 在完整测试前执行

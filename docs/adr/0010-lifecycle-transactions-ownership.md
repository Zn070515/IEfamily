# ADR-0010 统一生命周期、事务契约与跨域数据所有权

- 状态：Accepted
- 日期：2026-12-03
- 关联：ADR-0008、ADR-0009、DOMAIN_MAP

## 背景

第二轮评审指出：模块边界已建立，但生命周期状态、写事务与数据库所有权仍分散在各 Context 内，容易出现“检查与写入分离”“同一成员不同接口判定不同”“跨 Context 直接写表”的漂移。

## 决策

### 1. 统一生命周期

| 聚合 | 状态 | 规则 |
|---|---|---|
| Membership | pending / active / ended | **有效状态**由 `ends_at` 统一计算：`active` 且已过期视为 `ended`；后台设置过去时间时同步落库为 `ended`；搜索、`/me`、管理后台、工作/文化授权都使用同一判定 |
| Project | active / completed | 写命令必须在锁内确认 `active`；结束后任务不可改；交接包是结束后的步骤，允许在 `completed` 状态创建 |
| GameRoom | waiting → answering → revealed → … → finished | 命令显式校验 phase、round；答题受持久化 `answer_deadline` 约束；结算携带预期回合，过期计时器无效 |
| Asset | 版本只追加 | 追加版本锁资产行，并 share-lock 项目确认仍为 `active`；固定引用不随新版本变化 |

### 2. 事务契约

- 项目写命令统一走 `ProjectsAccessService.withLockedProject(actor, projectId, fn)`：事务内 `SELECT ... FOR UPDATE` 项目行，复查状态与参与关系后再写。
- 跨 Context 写项目相关内容（Knowledge 的资产创建/版本追加）使用 `lockActiveProject(c, projectId)`：在调用方事务内 share-lock 项目并确认 `active`。
- 游戏答题在事务内 `SELECT ... FOR UPDATE` 房间；开局、结算、推进均为条件更新。
- 审计写入接受事务客户端，保证与业务写入同事务。

### 3. 跨域数据所有权

| Context | 拥有的表 |
|---|---|
| membership | `accounts` `memberships` `account_openids` `departments` |
| social | `connections` `member_cards` |
| collaboration | `projects` `project_participants` `tasks` `work_items` |
| composition | `department_layouts` `modules` |
| experience | `game_rooms` `game_players` `game_answers` |
| knowledge | `assets` `asset_versions` `handover_packages` |

规则：

1. 只有拥有者可写自己的表；其他 Context 不得 INSERT/UPDATE/DELETE。
2. 读允许：自己的表 + 共享身份读模型（`accounts` `memberships` `departments`）。
3. 需要其他领域的读数据时，通过导出契约获取：例如 Knowledge 通过 `ProjectsAccessService.readableProjectIds()` / `projectTitles()` 读取项目可见性与标题，而不是 JOIN `projects`。
4. `platform/` 与 `seed/` 不参与业务表所有权检查。
5. 边界检查器同时扫描 TypeScript import 与 SQL 表名，违反即 CI 失败。

## 后果

- 新表必须先在所有权清单登记，否则 CI 拒绝写入。
- 跨域需求优先扩展契约，而不是直接读表。
- 当前 SQL 检查是正则级；后续可替换为 AST/查询构建器，但规则本身不变。
- 仍未覆盖：跨域事件/订阅契约、共享业务锚点；在出现真实消费方之前不引入消息基础设施。

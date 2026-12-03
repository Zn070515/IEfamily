# ADR-0011 从 ArtFlow v2 吸取的工程经验

- 状态：Accepted（部分待后续）
- 日期：2026-12-03
- 来源：ArtFlow-Plus `plus/`（Fastify + capability 架构）、`docs/invariants/`、`docs/incidents/`、`docs/architecture/target/`

## 已采纳

### 1. 权威状态冻结公众快照（LIFE-02 / 归档标题事故）

ArtFlow 事故：发布结果时标题 A，之后改为 B，归档却重新读取当前标题，导致历史与快照矛盾。

IEfamily：交接包创建时把 `project_title` 写入 `handover_packages`（迁移 `011`），列表与详情只读快照。项目此后改名不会改写已交接内容。回归用例：创建交接包 → 改项目标题 → 交接包标题不变。

### 2. 锁后重读并重新校验（AUTH-03）

所有权与状态判断必须在取得聚合锁之后对锁定行重新求值。IEfamily 的项目写命令统一走 `withLockedProject`：`SELECT ... FOR UPDATE` → 复查 `status` 与参与关系 → 再写。

### 3. 真实数据库并发证据（CONC-05）

并发正确性需要真实 PostgreSQL 双连接测试，而不是单线程断言。IEfamily 现有：并发开局、并发核验、并发结算、并发微信绑定、事务故障注入（触发器）。CI 每次运行。

### 4. 单一写命令与所有权（AUTH-01 / AUTH-08）

ArtFlow 反复修复 ORM `save/update/bulk_*` 绕过 command 的路径。IEfamily 用边界检查器强制：Controller 不直连 DB、Context 只写自有表、跨域读走契约。

### 5. 实时只负责提醒，HTTP 是恢复权威

ArtFlow 的实时层只使查询失效，HTTP 始终是恢复来源。IEfamily 的 `GET /games/:id` 是房间状态的恢复入口；WebSocket 只负责广播推进。后续前端重连应优先拉取 HTTP 状态。

## 暂不采纳（附触发条件）

| ArtFlow 规则 | 暂缓原因 | 何时引入 |
|---|---|---|
| 每个写命令携带 expected revision（CONC-01） | 项目/资产目前无 revision 列；单写入口已能阻止多数覆盖 | 出现多人同时编辑同一份项目/资产内容时 |
| 命令幂等回执 `command_id`（CONC-04） | 游戏答题已有 `cmdId` 去重；其他写命令暂无网络重试放大风险 | 开放移动网络重试或离线队列时 |
| outbox + 领域事件 + 投影（CONC-08） | 目前没有订阅方；先加基础设施会变成空转 | 出现第一个真实消费者（通知、搜索、传承建议）时 |
| 每条 GET 在注册时声明读面级别（AUTH-09） | 现有全局 Guard + 授权矩阵已覆盖；路由量尚小 | 读接口超过当前规模或出现新的匿名面时 |
| TEST/FORMAL 执行生命周期分离（AUTH-06） | 尚无正式执行会话概念 | 引入正式活动/彩排模式时 |
| 媒体网关与对象级私有资产（AUTH-04） | 资产目前只有文本/链接 | 接入真实文件上传时 |

## 后果

- 新领域在设计时先问三个问题：权威事实是什么、谁拥有它、进入权威状态时冻结什么。
- 事故教训以回归测试固定；没有测试的教训视为未吸收。
- 保持单体与最小基础设施，不为“像 ArtFlow”而引入 outbox / revision / 路由清单。

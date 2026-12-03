# ADR 索引与实现证据

每条 ADR 必须能指向实现位置与测试；未覆盖的部分显式标为“计划”。

| ADR | 状态 | 实现证据 | 测试 / 门禁 | 未覆盖 |
|---|---|---|---|---|
| 0001 原生小程序 | Accepted | `apps/miniprogram` | SP-01 真机、Automator E2E | Taro/uni-app 对照未执行 |
| 0002 NestJS 模块化单体 | Accepted | `apps/api` | 全量 API 测试 | — |
| 0003 PostgreSQL + SQL 迁移 | Accepted | `src/migrations`、`platform/db.ts` | `schema.e2e`、迁移计数 | — |
| 0004 原生 WebSocket | Accepted | `experience/games/gateway.ts` | 双客户端 WS 脚本、游戏测试 | 双真机验证 |
| 0005 Compose + Caddy | Accepted | `infra/` | 预览部署、证书检查 | 备份任务 |
| 0006 预览身份与微信登录 | Accepted | `auth.service`、`wechat.client` | 认证/微信/限流测试 | 刷新令牌、服务端登出 |
| 0007 领域模块 | Accepted | `contexts/*/*.module.ts` | `check-boundaries` | 依赖规则仍为静态扫描 |
| 0008 质量门禁 | Accepted | `test/authorization-matrix`、`schema`、故障注入 | CI | 通用契约 Harness |
| 0009 上下文目录 | Accepted | `src/contexts` | 边界检查 | — |
| 0010 生命周期/事务/所有权 | Accepted | `projects-access`、`games.service`、`check-boundaries` | 项目锁、游戏结算、所有权门禁 | 事件/订阅契约 |
| 0011 ArtFlow 经验 | Accepted | 交接快照、锁后校验 | `heritage.e2e` 快照用例 | OCC、outbox、读面声明 |
| 0012 待办/文件/锚点 | Accepted（预览） | `contexts/discovery`、`asset_files`、`anchors` | `inbox`/`files`/`anchors` e2e | 锚点治理 U-05 |
| 0013 文件存储防御 | Accepted（预览） | `file-storage.ts`、配额/限流、Caddy 限制 | `files`/`files-limits` e2e、预览冒烟 | 异地备份 |
| 0014 ClamAV 与备份调度 | Accepted（预览） | compose `clamav`、服务器 crontab | EICAR 400、备份产物 | 签名更新失败时上传不可用 |
| 0015 安全/逻辑评审修复 | Accepted（预览） | gateway、auth、connections、games、config | 8 项回归测试、`check:secrets` | 多实例限流 |
| 0016 第四轮跨域一致性 | Accepted（预览） | file 补偿、anchors 授权、schedule 过滤、slot 019 | `read-contract`、补偿/锚点/日程测试 | 通用契约接口 |
| 0017 审计抽象为门禁 | Accepted（预览） | `test/contracts/*`、CI 两步 | 消费者矩阵、Schema 不变量、状态机、故障注入 | 推荐等未来消费者 |
| 0018 统一搜索 | Accepted（预览） | `discovery/search`、域内搜索契约 | `search.e2e`、八消费者矩阵 | 分词、语义排序、缓存 |
| 0019 Batch A 运营韧性 | Accepted（预览） | 迁移 020、pool/迁移锁、健康检查、retention | 注册限流、保留、邀请/时间约束测试 | 负载基线、异地备份 |
| 0020 复审遗留收口 | Accepted（预览） | 分页、保留回滚、LIKE 转义、迁移超时、健康缓存 | 分页/并发/失效引用/保留测试 | 多实例限流、异地备份 |
| 0021 第五轮缺陷修复 | Accepted（预览） | 保留事务、密码原子、WS 过期、Harness 结构化 | 保留/密码/WS/时段/契约测试 | 锚点治理、改期语义 |
| 0022 主席团跨部门权限 | Accepted（预览） | `activeDepartmentScope`、工作/布局/核验 | `presidium.test`、UI 选择器 | 项目/文件不自动扩展 |
| 0023 第六轮复审修复 | Accepted（预览） | 注册/核验收紧、时段取消、保留级联、锚点可见性、trigram | `presidium`/`schedule`/`anchors`/`retention` 测试 | 异地备份、监控 |

## 本轮（第三轮评审后）补充

- WebSocket 每条命令重新校验签名、过期与 `token_version`，已建立连接也会被吊销。
- 项目事务内的成员资格在锁后重新读取；`complete` 与 `setRetrospective` 统一走锁定事务，审计同事务。
- 游戏计时器改为“房间 + 回合 + 世代”，迟到任务不能取消新计时器。
- 游戏进行中禁止中途加入；开局后只有既有玩家可重连。
- Memory 区分共同事实（`memories`）与个人叙述（`memory_contributions`），持久化 `occurred_at`。
- 交接包支持指定后继部门，其现任成员获得只读接续访问；结束离任后自动失效。

## 已知计划项

- 跨届“后继项目”关系与从历史模板创建新项目。
- 共享业务锚点、领域事件/订阅者契约。
- 通用生命周期与契约 Harness。
- 日程、通知、模拟应用注册契约。

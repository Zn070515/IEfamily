# ADR-0002 后端采用 NestJS 模块化单体

- 状态：Accepted（预览期）
- 日期：2026-12-03
- 关联：R05-01、R07-05、P-08、P-09、U-13

## 背景

候选为 ASP.NET Core、NestJS、Django。评价维度：领域边界表达、测试能力、单人维护与学院交接、2 vCPU / 4 GiB 资源、与小程序/Web 的技术一致性。

## 决策

后端使用 NestJS 11 + TypeScript，单进程模块化单体；按 `DOMAIN_MAP` 划分模块，但共用一个 PostgreSQL，不拆微服务、不引入 K8s。

## 证据

- SP-03：NestJS + `pg` + PostgreSQL 18 实现最小认证/事务/授权，10/10 用例通过；并发核验只有一个成功；重启后数据保留。
- VS-05a：14 个 API 用例通过；预览栈在 2 vCPU / 3.6 GiB ECS 上稳定运行。
- 身份从服务端会话派生，前端不传 `viewerId`。

## 替代方案与未选原因

- ASP.NET Core：类型与 SignalR 优秀，但学生团队交接门槛更高，且 SignalR 无官方小程序客户端。
- Django：CRUD 与后台开发快，但实时与严格领域边界需要额外约束，容易退化为单模型 CRUD。

## 后果

- 领域边界靠模块与显式服务约束，不靠进程隔离。
- 若未来需要独立部署某领域，模块已具备拆分基础，但不提前拆。
- 迁移成本：TypeScript 代码与 SQL 迁移均可移植到 Node 运行时。

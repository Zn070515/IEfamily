# ADR-0007 按领域拆分 Nest 模块并约束依赖

- 状态：Accepted（目录结构已由 ADR-0009 细化为 `contexts/`；模块划分与依赖规则仍有效）
- 日期：2026-12-03
- 关联：P-08、P-09、R05-01、ADR-0002

## 背景

首轮实现把全部 Controller/Service 注册在单一 `AppModule` 中，业务代码按目录分组，但没有形成 Nest 模块边界。随着 Heritage、Asset、Schedule 等域加入，单模块会放大跨域耦合与数据所有权模糊的问题。

## 决策

按 `DOMAIN_MAP` 的上下文拆分 Nest 模块，`AppModule` 只做装配：

| 模块 | 责任 |
|---|---|
| `AuthModule` | 登录、微信绑定、密码修改 |
| `AccountsModule` | 注册、待核验列表、单人核验 |
| `WorkModule` | 部门普通/内部工作 |
| `WorkspaceModule` | 模块注册表与部门布局 |
| `ProjectsModule` | 共享项目、参与关系、任务、复盘 |
| `ConnectionsModule` | 成员名片、邀请与传帮带 |
| `GamesModule` | 实时房间与游戏引擎（导出 `GamesService` 供传输层装配） |
| `DepartmentsModule` / `MembersModule` / `AdminModule` | 组织目录、成员发现、治理后台 |

依赖规则：

1. Controller 只依赖本模块的 Service，不直接访问其他域的表。
2. Service 拥有本域表的读写权；跨域只通过对方导出的 Service 或显式契约。
3. `db.ts`、`audit.ts`、`config.ts`、`access.ts` 属于基础设施/授权原语，不含领域规则。
4. 全局 `AuthGuard` 与 `ZodExceptionFilter` 只注册在应用宿主。
5. 新增域（Heritage/Asset/Schedule）必须先建模块并声明依赖，不允许直接塞进现有模块。

## 证据

- `main.ts` 的 WebSocket 装配通过 `app.get(GamesService)` 获取导出的服务。
- 现有 14 个测试文件 44 个用例在模块化后全部通过。

## 后果

- 依赖方向可审查，新域不会默认获得全库访问权。
- 暂不引入 Repository/Factory 等抽象；模块边界先于分层抽象。
- 若后续需要强制依赖规则，可在 CI 增加 import 边界检查。

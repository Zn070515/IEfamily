# ADR-0009 采用上下文目录结构（细化 ADR-0007）

- 状态：Accepted
- 日期：2026-12-03
- 关联：ADR-0007、ADR-0008、DOMAIN_MAP

## 背景

ADR-0007 把后端拆成了 Nest 模块，但文件仍平铺在 `src/<feature>/`。目录无法表达领域边界，新增 Heritage/Asset 时容易继续平铺。评审要求“在体量小的时候落实领域所有权与依赖方向”。

## 决策

目录直接镜像 `DOMAIN_MAP` 的上下文：

```
apps/api/src/
  main.ts  app.module.ts  app.controller.ts
  platform/                 # 基础设施，不依赖任何上下文
    config.ts  db.ts  audit.ts  session-account.ts  zod.filter.ts
  contexts/
    membership/             # Membership & Governance
      membership.module.ts
      access.ts             # 授权契约（跨上下文只读）
      auth/ accounts/ admin/ departments/
    social/                 # Social：发现、名片、传帮带
      social.module.ts
      members/ connections/
    collaboration/          # Collaboration：部门工作、共享项目
      collaboration.module.ts
      work/ projects/
    composition/            # Composition：工作台模块与部门布局
      composition.module.ts
      layout/
    experience/             # Experience：活动与实时互动
      experience.module.ts
      games/
  migrations/
  seed/
```

依赖规则（由 `scripts/check-boundaries.mjs` 强制）：

1. `AppModule` 只装配五个上下文模块与全局守卫/过滤器，不直接注册业务 Controller。
2. 上下文模块只 import 本上下文内的模块；功能模块不得跨上下文。
3. 跨上下文只允许两类契约：
   - `contexts/membership/access`（成员资格与部门授权原语）；
   - `contexts/membership/auth/{session.service,password,public.decorator,current.decorator}`（身份原语）。
4. `platform/` 不得依赖任何上下文。
5. Controller 不得直接 import `platform/db`，必须经本域 Service。
6. 迁移文件连续编号；新增域必须新建 `contexts/<domain>/` 与上下文模块。

## 理由

- 目录结构与领域模型一一对应，评审和新人交接可以按上下文阅读。
- 用检查脚本而不是口头约定约束依赖，避免“先放进去再说”。
- 保留单体部署：上下文是代码边界，不是进程边界。

## 后果

- 新增 Knowledge/Heritage、Asset、Schedule 时直接创建新上下文，不再往现有模块塞。
- 测试目录仍在 `apps/api/test/`，可按文件对应到上下文。
- `access.ts` 暂时是成员域的授权契约；若将来需要严格的领域服务调用，可把它收敛为 MembershipService 的导出接口，调用方无需再改路径。

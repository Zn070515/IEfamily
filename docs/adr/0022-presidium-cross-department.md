# ADR-0022：主席团跨部门权限

- 状态：Accepted（预览范围）
- 日期：2026-12-03
- 关联：R08-05、ADR-0008、ADR-0017

## 背景

用户明确：主席团全体现任成员对所有部门拥有“和各部门一样”的读写权，且只在正确生命周期内有效。此前的部门作用域检查只允许本部门现任成员，主席团无法查看/补充其他部门资料，也无法代部门核验。

## 决定

1. **身份判定**：`activeDepartmentScope(accountId)` 统一返回 `{active, departmentCode, presidium}`；`presidium = active && department_code = 'presidium'`，其中 active 同时要求 `status='active'` 且未过 `ends_at`。
2. **权限范围（与部门现任成员等同）**：
   - 工作记录：可读普通与内部记录，可新建普通/内部记录（WorkService）。
   - 部门布局：可读且 `editable=true`，可保存（WorkspaceService / `requireDepartmentMember`）。
   - 成员生命周期：可查看任一部分的待核验列表，可核验（AccountsService）。
   - 部门成员名录：与同部门成员一样可见 username（DepartmentsService）。
3. **生命周期**：离任或 `ends_at` 到期后，`activeDepartmentScope` 返回 `active=false`，上述权限立即收回；已登录 token 仍可用于文化区等其原有权限。
4. **不自动扩展**：项目、资产、文件、交接、记忆仍按项目参与/来源授权判断；主席团不会因为部门身份自动成为项目参与者。若需要跨部门项目资料，需按现有参与关系加入项目。
5. **UI 对齐**：工作页直接按服务端 `readOnly` 展示；部门目录新增“工作台”入口；核验页为主席团显示部门选择器。

## 理由

- 权限判断集中到 membership 的一个函数，避免每个部门作用域入口各写一套“是否主席团”。
- “等同部门现任成员”而不是新增超级管理员：主席团看到的仍是部门业务页面与操作，审计仍记录真实 actor 与部门。
- 生命周期以现有 `isActive` 为准，不引入新的到期任务。

## 后果

- 主席团成员可在任意部门创建工作记录、修改布局、核验成员；这些操作都会写审计，责任可追溯。
- 主席团账号离任后不再享有跨部门权限，但历史操作记录保留。
- 项目/文件不在此授权范围内；若用户期望主席团直接访问所有项目文件，需要另行定义，不能由本 ADR 推导。

## 证据

- `contexts/membership/access.ts`：`PRESIDIUM_CODE`、`activeDepartmentScope`、`requireDepartmentMember`
- `test/presidium.test.ts`：跨部门工作读写、布局保存、核验、离任回收
- 全量 41 个测试文件 154 个用例；边界 85 文件 / 20 迁移

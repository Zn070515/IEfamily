# ADR-0003 数据库采用 PostgreSQL 18 + 显式 SQL 迁移

- 状态：Accepted（预览期）
- 日期：2026-12-03
- 关联：R07-05、B-X-01、ADR-0002

## 背景

需要事务、唯一约束、并发核验、审计与未来版本/引用关系。候选为 PostgreSQL、MySQL、SQLite。

## 决策

使用 PostgreSQL 18；迁移为编号 SQL 文件，由 `runMigrations()` 顺序执行并记录在 `schema_migrations`。不引入 ORM。

## 证据

- SP-03：部分唯一索引 `one_active_membership` 在并发核验中只允许一条 `active` 关系。
- VS-05a：`ends_at` 在请求时计算，结束时间到达即拒绝写入，无需后台任务。
- 迁移在测试与预览环境重复执行均幂等。

## 替代方案与未选原因

- ORM/Prisma：减少样板，但引入生成步骤与隐式行为；预览期显式 SQL 更易审计。
- SQLite：无并发与部分索引能力，不满足核验并发。

## 后果

- 业务约束写在数据库（唯一索引、CHECK），应用层只做前置检查。
- 迁移文件只追加，不修改已应用文件；回滚以新迁移实现。

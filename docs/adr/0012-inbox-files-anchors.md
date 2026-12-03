# ADR-0012：待办聚合、私有文件与轻量共享锚点

- 状态：Accepted（预览范围）
- 日期：2026-12-03

## 背景

VS-01/VS-02 还缺三块可展示能力：统一待办入口、真实文件版本、跨业务关联。AGENTS 要求聚合入口不拥有源状态、文件下载按来源授权、共享锚点保持轻量且不预设未决治理规则（U-05）。

## 决定

1. **待办聚合是新的只读 Context**（`contexts/discovery`），不建表；条目只经 Social / Collaboration / Knowledge 的导出契约读取，不写回源业务。
2. **文件属于 Knowledge 的资产版本**：`asset_files` 与 `asset_versions` 1:1（按 asset+version），原文件名、MIME、字节数、sha256 落库；文件本体落 `UPLOAD_DIR`。下载唯一入口 `GET /files/:id`，每次按项目重新授权，不使用公开 URL。
3. **锚点是 Collaboration 的轻量分组**：只存标题、说明、链接（kind + 不透明 refId/url + label）。读取锚点不授予目标权限；目标页各自再校验。本轮不实现关闭、转移、治理与配额；U-05 仍未决。

## 理由

- 聚合 Context 没有表，天然无法成为第二写入源，边界检查也能静态验证。
- 私有下载 + 每次授权符合权限随现任关系回收的要求；固定 fileId 让交接快照不漂移。
- 锚点若引入所有者/终止规则，等于替用户决定 U-05；因此只做分组，先验证“同一件事跨业务可见”的价值。

## 后果

- 预览文件存本机卷，缺少配额、病毒扫描、备份与对象存储；正式环境需替换存储适配并加任务。
- 锚点链接可能因目标被删除或权限变化而失效，界面需要回退到来源页的错误提示。
- `check-boundaries` 新增 `asset_files`、`anchors`、`anchor_links` 所有权与三个只读契约允许项。

## 证据

- 迁移 `016_asset_files.sql`、`017_anchors.sql`
- `test/inbox.e2e.test.ts`、`test/files.e2e.test.ts`、`test/anchors.e2e.test.ts`
- 预览冒烟与开发者工具 9/9（见 K0 报告 E-29）

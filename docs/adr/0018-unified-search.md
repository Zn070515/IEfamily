# ADR-0018：统一搜索作为 Discovery 消费者

- 状态：Accepted（预览范围）
- 日期：2026-12-03
- 关联：ADR-0016、ADR-0017

## 背景

搜索是首版验收里的横切入口。若在 Discovery 里直接写跨域 SQL，会重演锚点/日程的授权漂移；正确做法是让每个来源域自行判断可见性，Discovery 只合并已授权结果。

## 决定

1. **入口**：`GET /search?q=`，需要已核验成员；`readContext` 拒绝待核验，观察者返回允许阅读的公开内容。
2. **来源与契约**：
   - Social：`MembersService.search`（观察者不查成员名录）。
   - Collaboration：`ProjectSearchService.search` 先用 `readableProjectIds` 取可读项目。
   - Knowledge：`KnowledgeSearchService` 只查可读项目下的资产、参与者自己的记忆、以及 Heritage 的 `searchVisibleHandovers`（含后继部门授权）。
   - Discovery 自有：锚点按标题/说明搜索（锚点本身对已核验成员可见）。
3. **结果形状**：扁平 `{type,id,title,subtitle}`；每条都能导航回来源业务，权限在来源页再次校验。空关键词返回空数组。
4. **上限**：每来源 10 条，避免预览环境一次拉全表。
5. **契约测试扩展**：消费者矩阵新增 `search` 探针，所有既有场景（参与者/非参与者/待核验/观察者/后继/离任）自动获得搜索可见性断言。
6. **小程序**：新增全局搜索页（分组徽标、点击回来源）、首页入口；成员列表同时修复为完整名册（见 `d14f56f`）。

## 不采用

- 在 Discovery 建跨域索引表或定时投影：预览规模没有性能必要，且会引入新的授权副本。
- 模糊语义/推荐排序：首版只需确定性关键词匹配；高级语义留待真实使用数据。

## 后果

- 搜索延迟是多个来源查询之和；当前每源独立限流查询，未做并发缓存。
- ILIKE 使用用户输入的通配符，可能匹配过宽；结果仍受来源授权限制，不构成越权。
- 中文分词与拼写纠错未实现，关键词需连续子串匹配。

## 证据

- `contexts/discovery/search/*`、`contexts/collaboration/projects/project-search.service.ts`、`contexts/knowledge/search/*`
- `test/search.e2e.test.ts`：成员跨来源命中、非参与者看不到内部项目、观察者只看公开、待核验 403、空查询为空
- `test/contracts/read-contract.test.ts`：八个消费者的完整矩阵
- 全量 34 个测试文件 137 个用例；开发者工具 5/5（首页入口、44 人完整名册、搜索命中、结果跳转）

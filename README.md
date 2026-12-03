# 信息 e 家 · Engineering Kickoff

**业务基线：V0.2 | 日期：2026-12-03 | 状态：允许启动工程筹备与验证，尚未通过技术选型门禁**

本包面向项目发起人及开发 Agent。依据本轮对话中已完成的 Round 01–07 决策、第一轮成熟产品机制调研及部署讨论整理。它是可放入新 Git 仓库的规格启动包，不是现成应用、技术选型结论或正式上线许可。

## 使用方式

1. 将本目录内容放入项目仓库根目录（已有仓库先检查现有文档，不覆盖未知内容）。
2. 让 Agent 首先阅读 `AGENTS.md` 和 `KICKOFF_PROMPT.md`，再按下列顺序读取材料。
3. 首次交付为基线审计、技术候选对照、关键 spike 结果与第一阶段实施计划；不应直接生成全量模块或实现未经批准的产品规则。
4. 关键技术验证通过、必要决策得到确认后，按纵向切片开发，逐次提交可运行成果。

## 文档索引

| 文档 | 用途 | 状态 |
|---|---|---|
| `GOAL.md` | 产品使命、原则、非目标 | 用户决策整理 |
| `docs/baseline/DECISIONS.md` | 七轮 68 项决策及覆盖关系 | 决策记录 |
| `docs/baseline/BUSINESS_BASELINE.md` | 归一化业务规则、授权边界 | 基线 |
| `docs/baseline/SCOPE.md` | 长期能力、首版范围、排除范围 | 基线 + 候选分配 |
| `docs/baseline/OPEN_QUESTIONS.md` | 未决事项、阻断条件、处理人 | 待收口 |
| `docs/research/PRODUCT_MECHANISMS.md` | 第一轮参考产品、平替审查、后续研究要求 | 研究摘要，需复核 |
| `docs/product/PRODUCT_SPEC.md` | 产品规格初稿及领域能力边界 | 规格种子 |
| `docs/domain/DOMAIN_MAP.md` | 候选上下文、生命周期与所有权 | 待验证 |
| `docs/contracts/CONTRACTS.md` | 跨域与授权契约候选 | 待细化 |
| `docs/architecture/TECH_SPIKES.md` | 技术候选、网络/实时/配置/部署验证门禁 | 待执行 |
| `docs/design/EXPERIENCE.md` | 方案 C、部门编辑器、体验约束 | 方向已确认，细节待定 |
| `docs/quality/QUALITY_STRATEGY.md` | 测试策略及追踪要求 | 工程约束与候选策略 |
| `docs/delivery/PREVIEW_SPEC.md` | 五条完整切片、首版验收 | 场景已确认，细节待收口 |
| `docs/delivery/ROADMAP.md` | 启动工作包、里程碑及门禁 | 实施建议 |
| `KICKOFF_PROMPT.md` | 可直接交给开发 Agent 的启动指令 | 使用入口 |

## 决策优先级

后轮用户明确决策 > 前轮用户明确决策 > 归一化基线 > 候选规格与研究建议。遇到冲突，不擅自选边；在 DECISIONS/OPEN_QUESTIONS 中记录并提交必要问题。文档中“建议”“候选”“待定”均不是已获批准的新增需求。研究资料是前轮公开文档调研的摘要，本包生成时未重新访问外部站点、未进行登录后真机体验，也未运行项目代码。

本包不含业务源码、真实成员数据、账号密钥、AppID、营业执照、部署凭据或学院授权材料。开发/预览环境使用合成数据，正式运行另行取得授权。

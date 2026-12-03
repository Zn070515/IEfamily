# Product Mechanisms · 第一轮成熟产品研究摘要

来源为前轮对话中基于公开产品帮助、开发文档与高校公开实践的研究。以下链接是研究索引，不代表本次打包重新访问或实测；Agent 应检查链接、版本及实际适用性，补充可核验的证据，不能推断商业产品内部架构。

| 参考 | 机制 | 可迁移价值 | 不照搬 |
|---|---|---|---|
| Donut | 自愿配对、介绍频道、暂停、话题 | 跨部门低成本连接 | 员工活跃考核和强制推送 |
| LinkedIn | 校友、组织与能力发现 | 找历届经验拥有者 | 影响力/好友数竞争 |
| ADPList | 发现、预约、单次/多人交流 | 双向经验交流过程 | 永久导师等级、收费、视频会议 |
| Discord | 空间发现、自助加入、局部可见性 | 兴趣圈/公共生活 | IM、语音频道、行政式服务器等级 |
| Spond | 活动、参与确认、候补、周期安排 | 轻量自组织活动 | 强制签到、复杂行政流程 |
| Discord Activities | 独立实例、参与者会话、宿主通信 | 房间/规则/生命周期/结果契约 | 假定小程序能运行浏览器 SDK/iframe |
| Google Photos | 回忆、共享相册、编辑与隐藏 | 记忆草稿、确认、不同视图 | 默认人脸识别、默认公开 |
| Notion | Wiki、页面维护、关系及视图 | 知识当前适用性、配置化空间 | 通用编辑器/低代码平台 |
| Obsidian | 反向链接、属性、关联 | 从事件/成员/资产/历史追溯 | 仅为了漂亮图谱引入图数据库 |
| GitHub Releases/Projects | 固定交付、说明、模板、视图 | 传承包、工作项多视图 | 向成员暴露 Git 操作 |
| Linear | 项目依赖、模板、进展 | 跨部门交付与复用 | Sprint/Story Point/人员绩效统计 |
| 飞书多维表格 | 应用模式、组件、自动化 | 受控配置编辑器与轻量事务 | 任意脚本和完整办公平台 |
| Doodle/Google Calendar | 时间征集、忙闲查询 | 日程协调、隐私最小化 | 导入完整私人日程 |
| Snipe-IT/Skedda | 借还、预约、资源可用性 | 轻量物资流转 | ERP/财务资产体系 |
| CampusGroups | 校园组织、参与、活动和记录 | 整体产品形态参考 | 全校 SaaS、角色考核、强制参与 |
| GitHub Webhooks | 来源验证、投递标识、重试 | 外部事件契约与失败恢复 | 把外部交付语义等同于内部事务 |

## 平替结论（定性候选，不删减长期范围）

- 核心自研：成员发现与连接、双向经验交流的业务记录、自治空间、共同经历、集体记忆/组织传承、部门配置及平台权限。这些价值主要来自统一身份、历史、事件和业务关系，而非单个功能优于成熟工具。
- 混合：媒体与资产存储使用成熟服务，平台拥有业务上下文和版本/引用；实时互动自研必要公共能力，玩法可在平台限制允许时扩展接入。
- 轻量自研：工作任务、日程聚合、资源借还、表单确认，只实现与团学真实工作及传承相关的增量，不追求通用办公功能覆盖。
- 外部承接：微信沟通、会议工具、学校正式审批、网盘/在线文档、ArtFlow 与晚自习专项业务。首版只用模拟应用契约。

## 研究索引

- Donut: https://help.donut.ai/en/articles/597029-what-are-donut-intros-how-does-donut-work
- ADPList: https://adplist.org/faqs
- Discord Community Onboarding: https://support.discord.com/hc/en-us/articles/11074987197975-Community-Onboarding-FAQ
- Discord Embedded App SDK: https://github.com/discord/embedded-app-sdk
- Spond: https://help.spond.com/app/en/articles/129730-features-in-events
- Notion Wiki: https://www.notion.com/help/wikis-and-verified-pages
- Notion relations: https://www.notion.com/help/relations-and-rollups
- Obsidian Backlinks: https://obsidian.md/help/plugins/backlinks
- GitHub Projects: https://docs.github.com/en/issues/planning-and-tracking-with-projects/learning-about-projects/about-projects
- GitHub Releases: https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases
- GitHub Webhooks: https://docs.github.com/en/webhooks/using-webhooks/best-practices-for-using-webhooks
- Linear: https://linear.app/docs/project-dependencies ; https://linear.app/docs/project-templates
- 飞书应用模式: https://www.feishu.cn/hc/zh-CN/articles/474779587401-使用多维表格应用模式
- Google Photos: https://support.google.com/photos/answer/9454489
- CampusGroups: https://www.readyeducation.com/campusgroups/
- Snipe-IT: https://snipe-it.readme.io/docs/overview
- Skedda: https://support.skedda.com/en/articles/112700-booking-conditions

下一轮每项记录：来源/访问日期、实际用户操作、业务价值、替代方案、适用与不适用场景、限制、关联决策 ID、首版必要性、证据缺口。未完成部门访谈、登录后体验、成本比较和小程序可行性验证，不得宣称已经证明采用率或性能。

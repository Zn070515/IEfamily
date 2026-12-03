# ADR-0015：安全与逻辑评审发现及修复

- 状态：Accepted（预览范围）
- 日期：2026-12-03
- 方法：Agensi 免费 skill `security-code-review`（信任边界 + OWASP/CWE 清单 + 严重度）与 `adversarial-code-review`（攻击面清单，修复须有可复现测试）

## 发现与处置

| # | 严重度 | 问题 | 位置 | 处置 |
|---|---|---|---|---|
| 1 | High | 公开仓库含真实名册初始密码字面量（自动化脚本与种子默认值），与 R08-04 冲突 | `.automator/*.js`、`seed/seed.ts` | 删除字面量；种子必须提供 `SEED_INITIAL_PASSWORD`；新增 `check:secrets` 进 CI。历史提交仍含该值，需轮换密码或重写历史 |
| 2 | Medium | WebSocket 默认 100 MiB 帧上限、无消息/连接限额，单账号可耗尽内存与数据库 | `games/gateway.ts` | 16 KiB 帧上限、60 条/10 秒、5 连接/账号；超限 1009/4429 |
| 3 | Medium | 时间提议可由提议者自己确认，绕过对方同意 | `connections.service.ts` | 确认人不得为提议者；列表返回 `mine`，UI 隐藏自己的确认按钮 |
| 4 | Medium | 游戏房间可无限创建（持久化行） | `games.controller.ts` | 每账号 10 间/分钟，超出 429 |
| 5 | Medium | 登录限流只按用户名，任意人可用 10 次错误密码锁死他人；无客户端 IP 维度 | `auth.service.ts`、`main.ts` | 按 IP+用户名限流并增设 IP 桶（50 次/10 分钟）；`trust proxy=1`（API 仅经 Caddy 暴露） |
| 6 | Low | 微信 `code2Session` 无超时，外部挂起会占用工作进程 | `wechat.client.ts` | 5 秒 AbortSignal；超时映射 401 |
| 7 | Low | 生产环境若漏配环境变量会以公开的开发密钥启动 | `platform/config.ts`、`main.ts` | 生产启动校验（会话密钥 ≥32 且非默认、管理员密码非默认），否则拒绝启动 |
| 8 | Low | 非法 UUID 路径参数返回 500 且暴露驱动错误 | `platform/db-error.filter.ts` | 22P02 → 400、23505 → 409、其余 DB 错误统一 500 |

## 已检查未发现问题

- SQL 注入：全部查询参数化；唯一动态列名来自服务端二选一枚举。
- 越权/IDOR：项目、任务、资产、交接、记忆、文件下载均在服务端重新授权；文件下载每次校验项目读权限。
- 会话：JWT HS256、`token_version` 撤销、密码修改后旧连接在下一命令关闭。
- 上传：扩展名 + 文件头校验、配额、原子写、ClamAV（前序 ADR-0013/0014）。
- 密钥扫描：修复后 `check:secrets` 通过（124 个跟踪文件）；依赖审计（官方 registry，`--omit=dev`）两个应用均为 0 漏洞。
- CORS 未开启、API 端口未对外发布、数据库端口未发布。

## 未验证/未修复

- 进程内限流在未来的多实例部署下不共享，需要 Redis/数据库计数。
- API 容器仍以 root 运行（仅 `cap_drop: ALL` + `no-new-privileges`）；改为非 root 需要卷属主初始化。
- 备份与源数据同机，不能防御主机级故障。
- 密码字面量仍在 git 历史中：正式运营前必须轮换初始密码；如需彻底清除历史需强推重写（需用户批准）。

## 证据

- `test/game-ws.e2e.test.ts`：超限帧 1009、消息洪泛 4429
- `test/schedule.e2e.test.ts`：提议者自确认 403
- `test/games-limits.e2e.test.ts`：建房限流 429
- `test/login-lockout.e2e.test.ts`：异 IP 正常登录、攻击 IP 仍 429
- `test/wechat-timeout.test.ts`、`test/config.test.ts`、`test/errors.e2e.test.ts`
- 全量：29 个测试文件 113 个用例通过；边界 75 文件 / 18 迁移；`check:secrets` 通过

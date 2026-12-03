# ADR-0014：启用 ClamAV 与备份调度

- 状态：Accepted（预览范围）
- 日期：2026-12-03
- 关联：ADR-0013

## 背景

ADR-0013 把 ClamAV 留为可选、备份只提供脚本。用户确认两项都要落地：文件必须在后端服务器上接受恶意内容扫描，备份要自动执行而不是依赖人工。

## 决定

1. **ClamAV 独立服务**：compose 增加 `clamav/clamav:stable`，签名库存 `ieh_clamav_db` 卷；`mem_limit: 1400m`；健康检查 `clamdcheck.sh`。
2. **失败关闭**：API 设置 `CLAMAV_HOST=clamav`、`CLAMAV_PORT=3310`、`CLAMAV_REQUIRED=1`，并 `depends_on` 其健康状态。扫描超时、连接失败或返回异常时上传 503，而不是跳过扫描。
3. **备份调度**：在 ECS `ecs-user` 的 crontab 安装每日 04:15 执行 `~/ieh-preview/infra/backup.sh`，日志写 `~/ieh-backups/backup.log`；脚本 `umask 077`，产物 0600，保留 14 天。
4. **资源边界**：不为 ClamAV 提升整机规格；以 1400 MiB 上限约束，实测常驻约 964 MiB。

## 理由

- 文件最终落到后端磁盘，恶意文件可能在下载后由用户打开；扫描必须发生在落盘前且不可被静默跳过。
- 单机预览的备份价值主要在于“自动化 + 可校验”，sha256 与保留策略足够当前阶段。
- 4 GiB 主机同时跑 db/api/caddy/ClamAV，必须设上限防止扫描高峰拖垮数据库。

## 后果

- 首次启动需下载签名库，`up -d` 会等待健康检查；部署窗口变长。
- ClamAV 崩溃或签名更新失败时，上传整体不可用（503），这是有意的取舍。
- 内存余量约 1.6 GB；同时进行多路 10 MB 扫描或未来加服务前需复测。
- 备份仍为同机存储，不能替代异地备份；正式环境应加异地/对象存储。

## 证据

- `infra/compose.preview.yml`（clamav、mem_limit、depends_on、CLAMAV_*）
- `infra/backup.sh` 与服务器 crontab（04:15）
- 预览：干净文件 201、EICAR 400；重启与限内存后复验一致；`clamdcheck.sh` 通过

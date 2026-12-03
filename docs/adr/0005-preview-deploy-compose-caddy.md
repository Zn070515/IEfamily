# ADR-0005 预览环境采用 Docker Compose + Caddy + Let's Encrypt

- 状态：Accepted（预览期）
- 日期：2026-12-03
- 关联：U-14、U-16、TECH_SPIKES 环境与部署

## 背景

需要在个人 ECS（2 vCPU / 3.6 GiB / 5 Mbps）上提供真实 HTTPS/WSS，供微信真机与体验版访问；正式运营另设门禁。

## 决策

预览栈为单机 Docker Compose：`db`（PostgreSQL 18）、`api`（NestJS，仅容器网络）、`proxy`（Caddy，发布 80/443）。Caddy 自动签发与续期 Let's Encrypt 证书；管理后台静态文件由 Caddy 在 `/console/` 提供。

## 证据

- `https://xinxu-artflow.com/healthz` 200；证书 `CN=xinxu-artflow.com`，有效期 2026-12-03 → 2027-03-03，完整链路校验通过。
- 微信真机（iPhone 16 Pro，基础库 3.18.1）HTTPS/WSS 均成功。
- 数据库不在公网暴露；API 不发布宿主端口。

## 替代方案与未选原因

- 微信云托管：省运维，但计费与协议限制需另行验证，且容易绑定专有 SDK。
- Nginx：可行，但证书签发与 HTTP/3 需额外配置。

## 后果

- 5 Mbps 出网带宽是硬约束；媒体资产后续必须评估 OSS/CDN，不能依赖 ECS 直出。
- 单机无高可用；预览可接受，正式运营前必须重新设计容量、备份与故障恢复。
- 正式环境必须使用学院主体备案域名与授权资源，不复用个人预览配置。

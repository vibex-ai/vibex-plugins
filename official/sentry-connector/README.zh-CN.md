# Sentry 错误监控连接器

**Vibex** 官方零依赖 Sentry 错误监控连接器。支持 **Sentry Cloud** 与 **企业自托管（Self-Hosted）Sentry**，可在 Vibex 原生 GPUI 右侧栏直接浏览异常列表、查看格式化堆栈与面包屑、一键发送至当前 Agent 定位并修复代码、接收 HMAC-SHA256 实时 Webhook 告警，并支持后台定时轮询。

## 核心能力

- **同时支持云端与自托管实例**：开箱即用 `https://sentry.io`，也可通过 `baseUrl` 配置项连接区域云端或企业内网自托管 Sentry（通过 `privateHosts: ["${setting:baseUrl}"]` 受控放行）。
- **零明文密钥泄露**：`authToken` 与 `webhookSecret` 仅保存在系统密钥链中，由 Vibex Rust HTTP 代理在宿主侧注入 `Authorization: Bearer ${secret:authToken}`，插件沙箱全程不接触明文密钥。
- **6 个纯 JS Agent 工具**（同时兼容桌面端视图与 `vibex-server` 常驻热池 QuickJS Worker）：
  - `plugin__sentry-connector__list_issues` — 按组织、项目、状态与 Sentry 检索语法查询异常列表
  - `plugin__sentry-connector__get_issue_events` — 获取完整异常详情、格式化堆栈帧、标签、面包屑、触发位置与 Release 版本
  - `plugin__sentry-connector__resolve_issue` — 一键将异常标记为 `resolved`、`ignored` 或 `unresolved`
  - `plugin__sentry-connector__add_comment` — 向 Sentry 异常时间线写入排查笔记与修复说明
  - `plugin__sentry-connector__poll_new_issues` — 结合 KV 存储与热池内存缓存去重拉取新增未解决异常
  - `plugin__sentry-connector__handle_webhook` — 解析并记录经过签名校验的 Sentry 实时告警
- **实时 Webhook 与后台定时轮询**：声明 `sentry-events`（校验 `sentry-hook-signature` HMAC-SHA256）与可选启用的 `poll-unresolved-issues`（每 300 秒轮询一次）。
- **原生 GPUI 排查工作台与状态栏**：支持错误级别徽标与事件计数、堆栈 Markdown 原生阅读器、一键「发给 Agent 修复」、一键「解决」、工具调用与告警日志、明暗主题同步及多语言实时切换。

## 快速配置

1. 在 Sentry 中创建具备 `project:read`、`event:read`、`event:write` 权限的 **Auth Token** 或 **Internal Integration**。
2. 在 Vibex 中前往 **配置中心 → 插件 → Sentry 错误监控连接器 → 配置**：
   - 将令牌粘贴至 **Sentry 认证令牌（authToken）**。
   - 填写 **组织标识（organization）** 及可选的 **项目标识（project）**。
   - 若使用自托管 Sentry，请将 **Sentry 服务地址（baseUrl）** 修改为你的实例地址。
   - 如需接收实时告警，可填写 **Webhook 签名密钥（webhookSecret）** 并指向 `POST /webhooks/plugins/sentry-connector/sentry-events`。
3. 点击右侧活动栏中的 **Sentry** 图标开始排查，或直接向任意 Agent 提问：*「列出当前未解决的 Sentry 报错并分析堆栈根因。」*

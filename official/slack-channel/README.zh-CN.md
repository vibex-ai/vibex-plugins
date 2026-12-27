# Slack 双向 IM 频道连接器

**Vibex** 官方 **Slack 双向 IM 频道**插件，完整示范 `contributes.imChannels`（`PluginImAdapter`）、HMAC 校验 Events Webhook、Slack Block Kit 交互按钮、桌面端可选轮询兜底、纯 JS Agent 工具以及原生 GPUI 控制台与状态栏指示器。

## 核心亮点

- **原生双向 IM 频道桥接（`contributes.imChannels`）**：
  - 将 `slack` 直接注册到 Vibex `ImChannelService`，通过 `PluginImAdapter` 驱动实时双向对话。
  - **出站传输（`slack_im_outbound`）**：支持 `send_text`、`send_markdown`（自动将 Markdown 转为 Slack `mrkdwn`）、`edit_text`（`chat.update`）、`create_thread`、`answer_callback`，并将交互按钮自动渲染为 Slack **Block Kit `actions`** 按钮。
  - **连接探活（`slack_im_probe`）**：通过密钥链代签调用 `POST https://slack.com/api/auth.test`，实时返回机器人身份与工作区名称。
  - **入站 Webhook（`slack-events` → `slack_webhook_ingest`）**：由 Vibex Rust 宿主使用 `signingSecret` 校验 `POST /webhooks/plugins/slack-channel/slack-events` 的 HMAC-SHA256 签名，自动处理 Slack `url_verification` 挑战并过滤机器人自身回声，将标准化 `imInboundEvents` 路由至 `ImChannelService`。
  - **桌面端可选轮询兜底（`poll-slack-mentions`）**：默认关闭（`enabledByDefault: false`，120 秒周期）；若本地桌面端无公网 Webhook 地址，可在插件设置中开启定时轮询 `defaultChannelId`。
- **零明文密钥泄漏**：`botToken`（`xoxb-...`）与 `signingSecret` 全程保存在系统密钥链中，仅由 Rust 宿主代理向 `https://slack.com/api/*` 注入认证请求头。
- **Agent 工具**：提供 `list_channels`、`read_channel_history`、`post_message` 及 IM 桥接工具。
- **原生 GPUI 控制台与底部状态栏**：一键测试 Bot 连接、浏览频道与消息线程、快速发消息、一键 **发给 Agent**，支持中英文实时切换。

## 快速配置

1. 前往 [api.slack.com/apps](https://api.slack.com/apps) 创建 Slack App，授予 Bot 权限（`chat:write`、`channels:read`、`groups:read`、`channels:history`、`groups:history`、`im:history`），安装到工作区并复制 **Bot User OAuth Token**（`xoxb-...`）与 **Signing Secret**。
2. 打开 Vibex **配置中心 → 插件 → Slack 双向 IM 频道连接器 → 配置**：
   - 保存 `botToken` 与 `signingSecret`（仅存于系统密钥链）。
   - 可选填写 `defaultChannelId`（如 `C01234567`）。
3. 前往 **设置 → 连接 → IM 频道 → 插件连接器 → Slack** 绑定双向 IM 频道。
4. 在 `vibex-server` 上将 Webhook 转发至 `POST /webhooks/plugins/slack-channel/slack-events`（或在纯桌面端场景下启用 `poll-slack-mentions` 定时任务）。

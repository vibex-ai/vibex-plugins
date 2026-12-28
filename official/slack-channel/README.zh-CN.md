# Slack

把 Slack 和 Vibex 连起来：既可以在 Slack 里直接给 Vibex 发消息、收回复，也可以在 Vibex 右侧栏查看频道消息、快速发送内容。

## 你可以用它做什么

- **在 Slack 里远程协作**：在频道或私信中直接与 Vibex 对话，回复会自动带上排版和快捷操作按钮。
- **侧栏看消息、发通知**：不用切窗口就能浏览频道和消息线程，一键把讨论内容发给 Agent 处理，或者让 Agent 帮你总结频道动态。
- **状态栏查看连接情况**：随时确认机器人是否在线，支持一键测试连接。

## 开始使用

1. 前往 [api.slack.com/apps](https://api.slack.com/apps) 创建一个 Slack App，授予机器人权限（`chat:write`、`channels:read`、`groups:read`、`channels:history`、`groups:history`、`im:history`），安装到工作区后复制 **Bot User OAuth Token**（`xoxb-...`）和 **Signing Secret**。
2. 打开 **配置中心 → 插件 → Slack → 配置**，填入 `botToken` 和 `signingSecret`，可选填写默认频道 ID（`defaultChannelId`，如 `C01234567`）。
3. 前往 **设置 → 连接 → IM 频道 → 插件连接器 → Slack** 开启绑定。
4. 接收实时消息的方式二选一：
   - **有公网服务（推荐）**：将 Slack Events Webhook 指向 `POST /webhooks/plugins/slack-channel/slack-events`。
   - **仅本地桌面端**：在插件设置中开启定时检查默认频道（每 2 分钟一次）。

> **安全提示**：令牌和密钥保存在系统钥匙串里，不会以明文暴露给插件。

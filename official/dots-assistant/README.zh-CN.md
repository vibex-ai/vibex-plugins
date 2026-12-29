# Dots

将你的 [ChatGPT Dots](https://chatgpt.com/dots) 主助手接入 Vibex Bot 空间，支持直接文本对话、接收主动更新以及本地 Bot 委派外包。

## 你可以用它做什么

- **同步主对话**：镜像你的主 Dot 历史消息、思考过程与回复，自动去重且不重复发送。
- **本地 Bot 委派**：在本地写代码 Bot 或群聊里 `@Dots`，以脱敏后的纯文本摘要委派非写代码任务。
- **复用现有登录态**：自动复用本机 Codex CLI 的 ChatGPT 登录状态，也可在插件配置中改用系统钥匙串保存的手动 Token。

## 开始使用

1. 确保已通过 `codex login` 登录 ChatGPT 账号（或在 **配置中心 → 插件 → Dots → 配置** 中填写 `accessToken` 与 `chatgptAccountId`）。
2. 在 **配置中心 → 插件 → 发现** 中安装 **Dots** 插件。
3. 切换到 **Bot 空间**，点击侧边栏 **`+` → 接入云端助手**，选择 **Dots** 并点击连接即可。

> **安全边界**：所有请求均严格锁定至 `https://chatgpt.com/backend-api/*` 且禁止跨站重定向，令牌绝不会泄露给第三方域名；本插件无任何本地工作区、Git 或终端权限。

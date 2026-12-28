# Linear

在 Vibex 里直接浏览、创建、更新和评论 Linear 工单，一键把需求上下文交给 Agent 实现，还能在提交代码时自动关联工单。

## 你可以用它做什么

- **随时看需求和建单**：按团队、状态或指派人筛选工单，查看完整描述、标签、建议分支名和评论，也能直接新建工单。
- **一键交给 Agent 实现**：选中工单即可把需求发送给当前会话，让 Agent 对照验收标准写代码。
- **自动同步进度**：开启后，Git 提交信息里带工单号（如 `ENG-123`）时，会自动给对应工单留一条评论。

## 开始使用

打开 **配置中心 → 插件 → Linear → 配置**，选择一种登录方式：

- **方式一（最简单，API Key）**：在 Linear 的 **Settings → Account → Security & Access** 创建一个 API Key（`lin_api_...`），粘贴到 `apiKey` 保存即可。
- **方式二（浏览器授权）**：填写你在 Linear 创建的 OAuth 应用的 `oauthClientId` 和 `oauthClientSecret`，然后在面板里点击连接按钮完成授权。

按需还可填写默认团队标识（如 `ENG`）、开启「Git 提交自动评论关联工单」，或配置 Webhook 接收实时事件（`POST /webhooks/plugins/linear-connector/linear-events`）。

> **安全提示**：所有凭证均保存在系统钥匙串里，插件本身看不到明文。

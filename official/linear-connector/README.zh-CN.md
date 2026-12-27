# Linear 需求与工单连接器

**Vibex** 官方零依赖 Linear 工单与研发协作连接器。在 Vibex 原生 GPUI 右侧栏中直接检索、创建、流转与评论 Linear 工单，一键将完整需求上下文发送给当前 Agent 实现，接收经过 HMAC-SHA256 签名校验的实时 Webhook，并在 Git 提交时自动关联 Linear 工单。

## 核心能力

- **双模安全认证（OAuth 2.0 PKCE + 个人 API Key）**：
  - **Linear OAuth 2.0 PKCE**：在配置中填入 `oauthClientId` 与 `oauthClientSecret` 后一键完成浏览器授权（使用 `Authorization: Bearer ${oauth:access_token}` 并支持自动刷新）。
  - **个人 API Key 一步接入**：粘贴 `lin_api_...` 至 **Linear 个人 API Key（apiKey）**（使用 `Authorization: ${secret:apiKey}`）。
  - 所有密钥均保存在系统密钥链中，仅由 Vibex Rust HTTP 代理在请求 `POST https://api.linear.app/graphql` 时注入，明文绝不进入插件沙箱。
- **7 个纯 JS Agent 工具**（桌面端视图与 `vibex-server` 常驻热池 QuickJS Worker 均完整支持，并缓存团队与工作流状态）：
  - `plugin__linear-connector__list_issues` — 按关键词、团队标识、状态或当前指派人检索工单
  - `plugin__linear-connector__get_issue` — 获取完整描述、标签、推荐 Git 分支名 `branchName` 与评论
  - `plugin__linear-connector__create_issue` — 按团队创建带 Markdown 正文与优先级的新工单
  - `plugin__linear-connector__update_issue_state` — 流转工单至指定工作流状态
  - `plugin__linear-connector__add_comment` — 向工单添加 Markdown 进展评论
  - `plugin__linear-connector__on_git_commit` — 响应 `git.committed` 钩子自动提取工单号（如 `ENG-123`）并按需评论
  - `plugin__linear-connector__handle_webhook` — 解析并记录经过 `linear-signature`（HMAC-SHA256）校验的实时事件
- **原生 GPUI 工单面板与状态栏**：支持团队筛选、内联创建工单、Markdown 原生阅读、一键「发给 Agent」、状态快捷流转、工具与 Webhook 日志、明暗主题同步及多语言实时切换。

## 快速配置

1. **方式一（个人 API Key）**：在 Linear 的 **Settings → Account → Security & Access** 创建个人 API Key，并粘贴至 **配置中心 → 插件 → Linear 需求与工单连接器 → 配置 → Linear 个人 API Key**。
2. **方式二（OAuth 2.0 PKCE）**：在 Linear 创建 OAuth 应用，在配置中填入 `oauthClientId` 与 `oauthClientSecret`，随后在 Linear 面板点击 **通过 OAuth 连接 Linear**。
3. 可选填写 **默认团队标识（defaultTeamKey，如 ENG）**、开启 **Git 提交时自动评论关联工单**，或填写 **Webhook 签名密钥**（指向 `POST /webhooks/plugins/linear-connector/linear-events`）。
4. 打开右侧活动栏中的 **Linear** 图标，或直接对 Agent 说：*「读取 Linear 工单 ENG-123 并按验收标准完成实现。」*

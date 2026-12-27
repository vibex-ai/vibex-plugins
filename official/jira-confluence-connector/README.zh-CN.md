# Jira 与 Confluence 企业连接器

**Vibex** 官方零依赖 **Jira & Confluence** 连接器，原生同时支持 **企业私有化内网部署（Server / Data Center）** 与 **Atlassian Cloud**。

## 核心亮点

- **企业内网私有化 + Cloud 双模架构**：
  - **私有化 Server / Data Center（`server_dc`）**：使用 Jira REST API v2 与 Confluence REST API 及个人访问令牌（`Authorization: Bearer ${secret:jiraToken}`），基于 Vibex 用户审批的 `privateHosts`（`${setting:jiraBaseUrl}`、`${setting:confluenceBaseUrl}`）及内网 HTTP 支持（`allowInsecureHttp: true`）；Rust 宿主始终硬拦截云元数据端点（`169.254.169.254` 等）。
  - **Atlassian Cloud（`cloud`）**：使用 Jira REST API v3（内置 ADF 双向转换）与 Confluence `/wiki/rest/api/`，通过白名单 `*.atlassian.net` 与密钥链托管的 Basic Auth（`Basic ${secret:atlassianBasicAuth}`）或 Bearer PAT 通信。
- **零明文密钥泄漏**：凭证全程保存在系统密钥链中，无论桌面端还是无头 `vibex-server` 均在 Rust 宿主层完成代签注入。
- **6 个纯 JS Agent 工具**（由预热 QuickJS 后台 Worker `bg/worker.js` 提供查询缓存与并发响应）：
  - `plugin__jira-confluence-connector__search_jira_issues` — 按 JQL 或项目 Key 搜索工单
  - `plugin__jira-confluence-connector__get_jira_issue` — 获取工单详情、正文（兼容 ADF/纯文本）、评论与子任务
  - `plugin__jira-confluence-connector__transition_jira_issue` — 按流转名称（不区分大小写）推进工单状态
  - `plugin__jira-confluence-connector__add_jira_comment` — 自动按 Server v2 文本或 Cloud v3 ADF 格式发表评论
  - `plugin__jira-confluence-connector__search_confluence_pages` — 基于 CQL 检索知识库页面
  - `plugin__jira-confluence-connector__get_confluence_page` — 将 Confluence XHTML 存储格式转换为整洁的 Markdown
- **原生 GPUI 右侧栏面板**：内置 Jira 工单列表/详情/评论、Confluence 文档检索与 Markdown 预览、一键 **发给 Agent**、以及 Cloud / 私有化内网连接诊断面板，支持中英文实时切换。

## 快速配置

### 企业私有化内网（Server / Data Center）
1. 打开 **配置中心 → 插件 → Jira 与 Confluence 企业连接器 → 配置**。
2. 保持 **部署模式** 为 `server_dc`。
3. 填写 **Jira 服务地址**（如 `https://jira.corp.internal` 或 `http://10.0.1.20:8080`）与可选的 **Confluence 服务地址**（如 `https://wiki.corp.internal`）。
4. 将个人访问令牌（PAT）保存到 `jiraToken` 并保存配置，按提示批准私有内网主机权限。

### Atlassian Cloud
1. 将 **部署模式** 切换为 `cloud`。
2. 填写 **Jira 服务地址** 为 `https://<your-site>.atlassian.net`（**Confluence 服务地址** 留空将自动使用 `<jiraBaseUrl>/wiki`）。
3. 将 `邮箱:API_Token` 做 Base64 编码后填入 `atlassianBasicAuth` 并保存。
4. 点击右侧栏 **Jira & Confluence** 图标，或直接在对话中让 Agent 读取任意工单（如 `ENG-101`）。

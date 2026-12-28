# Jira & Confluence

把 Jira 工单和 Confluence 文档带进 Vibex，同时支持公司内网私有部署（Server / Data Center）和 Atlassian Cloud。

## 你可以用它做什么

- **看工单、推进度**：按关键词、项目或 JQL 查工单，查看详情、评论和子任务，也能直接流转状态或发表评论。
- **查 Wiki 文档**：检索 Confluence 页面并直接阅读排版好的内容，一键把需求文档或工单上下文发给 Agent。
- **配合 Agent 干活**：可以直接说：
  - *「帮我查 PROJ-123 的需求和最新评论」*
  - *「把这张单子流转到进行中，并留一条处理说明」*
  - *「在 Confluence 里找一下发布回滚手册」*

## 开始使用

打开 **配置中心 → 插件 → Jira & Confluence → 配置**：

- **公司内网版（Server / Data Center）**
  1. 部署模式保持为 `server_dc`。
  2. 填写 Jira 地址（如 `https://jira.corp.internal`），如有独立的 Confluence 再填 Confluence 地址。
  3. 填入个人访问令牌（`jiraToken`），保存后按提示允许访问你的内网地址。

- **云端版（Atlassian Cloud）**
  1. 将部署模式切换为 `cloud`。
  2. 填写 Jira 地址（如 `https://your-site.atlassian.net`），Confluence 地址留空即可自动使用 `/wiki`。
  3. 填入对应的认证凭证并保存，可选设置默认项目和默认空间。

> **安全提示**：访问凭证保存在系统钥匙串里；内网地址仅在你确认允许后才会访问。

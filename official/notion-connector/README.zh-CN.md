# Notion 知识库连接器

**Vibex** 官方零依赖 Notion 知识库连接器（`v0.2.0`）。在原生 GPUI 右侧栏与独立浮窗中直接搜索、阅读、创建与追加 Notion 页面，一键将页面正文注入当前 Agent 会话，并通过独立热池 QuickJS 后台 Worker（`bg/worker.js`）在桌面端与无头 `vibex-server` 上高速执行 4 个纯 JS Notion 工具，无需安装 Node.js 或 Python 子进程。

## 核心亮点

- **热池 QuickJS 后台 Worker（`bg/worker.js`）**：基于 `@vibex-ai/api` 独立承载 4 个 Agent 工具调用，无需挂载 UI 即可在桌面端与 `vibex-server` 复用热池实例，内置 60 秒页面内容块内存缓存（写入时自动失效）。
- **系统密钥链请求头模板代理**：Notion Token 与 OAuth 令牌全程保存在 OS Keychain 中，请求直接声明 `Authorization: Bearer ${secret:notionToken}` 或 `Bearer ${oauth:access_token}` 请求头模板，仅由 Vibex Rust 宿主在请求白名单 `https://api.notion.com/v1/*` 时展开并自动刷新 OAuth，明文密钥绝不进入插件沙箱。
- **双模认证**：
  - **一步式内部集成 Token**：在 **配置中心 → 插件 → Notion 知识库连接器 → 配置** 中粘贴 `ntn_...` / `secret_...` 即可立即生效。
  - **Notion OAuth 2.0 浏览器授权**：也支持配置 OAuth Client ID / Secret 后一键点击 **连接 Notion** 完成本地回环回调授权。
- **4 个零依赖纯 JS Agent 工具**（通过 `Agent-delegation` 自动暴露给所有 Agent）：
  - `plugin__notion-connector__search_pages` — 按关键词检索页面与数据库
  - `plugin__notion-connector__get_page` — 读取页面元信息并转换为干净的 Markdown（60 秒热池缓存）
  - `plugin__notion-connector__create_page` — 将结构化 Markdown 直接创建为 Notion 页面
  - `plugin__notion-connector__append_blocks` — 向已有页面追加标题、待办清单与代码块
- **原生 GPUI 浏览器、独立浮窗与状态栏（`@vibex-ai/ui`）**：全面升级至 `@vibex-ai/api` 与 `@vibex-ai/ui` 虚拟模块门面，支持按工作区收藏页面、原生 Markdown 预览、独立浮窗阅读、底部状态栏状态指示，以及一键 **发给 Agent** 注入当前编码会话。
- **全套 Shell 与 Agent 生态集成**：内置 4 个命令面板动作、面板快捷菜单、`notion-kb` Skill、2 个 Prompt 模板、工作区/会话 Hooks、可选官方远程 MCP 服务（`https://mcp.notion.com/mcp`）以及 10 语种即时切换。

## 60 秒快速上手

1. 前往 [Notion Integrations](https://www.notion.so/profile/integrations) 创建一个内部集成（Internal Integration）并复制 Token。
2. 在 Notion 中打开需要共享的页面或父页面 → 右上角 **⋯ → Connections** 关联刚创建的集成。
3. 在 Vibex 中打开 **配置中心 → 插件 → Notion 知识库连接器 → 配置**，将 Token 粘贴到「Notion 内部集成令牌」并保存。
4. 点击右侧栏 **Notion** 图标即可浏览知识库，或直接在对话里让 Agent 检索并同步文档。

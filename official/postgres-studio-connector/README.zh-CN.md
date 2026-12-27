# PostgreSQL 数据库工作室

**Vibex** 官方 `mcp_bundle` 旗舰插件：集中展示持久化 **`stdio` MCP 子进程池**（`@modelcontextprotocol/server-postgres`）、**OS Keychain 凭证宿主注入**、**严格只读 SQL 安全守卫**、**QuickJS 热池 Schema 缓存** 以及 **原生 GPUI 表结构与查询工作台**。

## 核心亮点

- **持久化 `stdio` MCP 子进程池（`contributes.mcpServers`）**：在 Vibex 宿主托管的 MCP 会话池中按需启动并复用 `@modelcontextprotocol/server-postgres`，支持空闲自动回收与崩溃退避，通过 `vibex.mcp.callOwnTool` 同时服务插件与所有 Agent。
- **OS Keychain 凭证隔离**：PostgreSQL 连接串（`databaseUrl`）仅保存在系统密钥链中，由 Rust 宿主通过 `${secret:databaseUrl}` 直接注入子进程；明文连接串绝不进入插件 JS 沙箱，也无需声明插件网络权限。
- **QuickJS 热池后台 Worker（`bg/worker.js`）**：同时兼容桌面端与无头 `vibex-server`，内置 60 秒内存 Schema / 表结构缓存，大幅加速 Agent 连续查表体验。
- **严格只读 SQL 安全守卫**：内置完整 SQL 词法分析器（支持单双引号、PostgreSQL `$$` 美元引号与嵌套注释），拦截 `DROP`、`DELETE`、`UPDATE`、`INSERT`、`ALTER`、`TRUNCATE`、`GRANT`、`REVOKE`、`CREATE`、写操作 CTE、锁表子句、`EXPLAIN ANALYZE` 与分号多语句堆叠，并在缺少 `LIMIT` 时自动追加行数上限（`maxRows`）。
- **4 个受保护的 Agent 工具**：
  - `plugin__postgres-studio-connector__list_tables` — 列出指定 Schema 下的表与视图（热池缓存）
  - `plugin__postgres-studio-connector__describe_table` — 查看字段、类型、约束与索引详情
  - `plugin__postgres-studio-connector__run_readonly_query` — 执行受保护的只读 SQL 并自动补全 `LIMIT`
  - `plugin__postgres-studio-connector__explain_query` — 安全执行 `EXPLAIN (FORMAT JSON)`，杜绝 `ANALYZE` 副作用
- **原生 GPUI 表结构与查询工作台**：支持表列表检索、字段/索引检视、一键「发送表结构给 Agent」、只读 SQL 执行与表格结果预览，以及实时 MCP 子进程状态与工具调用日志（中英双语实时切换）。

## 快速上手

1. 建议先创建一个 **只读** PostgreSQL 角色，准备连接字符串，例如：
   `postgresql://readonly_user:password@localhost:5432/mydb`
2. 在 Vibex 中打开 **配置中心 → 插件 → PostgreSQL 数据库工作室 → 配置**。
3. 将连接串填入 **PostgreSQL 连接字符串（URI）**（`databaseUrl`），按需调整 `defaultSchema`、`maxRows` 与 `strictReadOnly` 后保存。
4. 点击右侧活动栏中的 **PostgreSQL Studio** 图标即可探索库表结构，或直接让 Agent 帮你分析查询计划与生成安全迁移脚本。

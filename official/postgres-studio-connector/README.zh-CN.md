# PostgreSQL

在 Vibex 里直接浏览 PostgreSQL 的表结构、运行只读 SQL 查询，也能让 Agent 帮你查表、分析慢查询和写迁移脚本。

## 你可以用它做什么

- **浏览库表结构**：搜索表和视图，查看字段类型、约束和索引，一键把表结构发给 Agent 作为上下文。
- **安心查数据**：在右侧面板执行 SQL 并以表格预览结果。默认开启只读保护，自动拦掉删表、改数据等危险操作，并自动限制返回行数。
- **配合 Agent 排查**：可以直接问 Agent：
  - *「帮我看看 users 表有哪些字段和索引」*
  - *「分析这条查询为什么慢，并给出优化建议」*

## 开始使用

1. 建议先在数据库里准备一个 **只读账号**，拿到连接地址，例如：
   `postgresql://readonly_user:password@localhost:5432/mydb`
2. 打开 **配置中心 → 插件 → PostgreSQL → 配置**，填入连接地址（`databaseUrl`），按需调整默认 Schema（`defaultSchema`）、最大返回行数（`maxRows`）和只读开关（`strictReadOnly`）。
3. 点击右侧栏的 **PostgreSQL** 图标即可使用。

> **安全提示**：连接地址保存在系统钥匙串里，插件本身不会接触明文密码。

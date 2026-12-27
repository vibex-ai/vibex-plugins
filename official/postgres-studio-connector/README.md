# PostgreSQL Studio Connector

Official **Vibex** `mcp_bundle` flagship showcasing a persistent **`stdio` MCP subprocess pool** (`@modelcontextprotocol/server-postgres`), **OS Keychain credential injection**, a **strict read-only SQL guard**, a **warm QuickJS schema cache**, and a **native GPUI Schema & Query Explorer**.

## Highlights

- **Persistent `stdio` MCP Subprocess Pool (`contributes.mcpServers`)**: Spawns `@modelcontextprotocol/server-postgres` on demand inside Vibex's hardened MCP session pool (with idle TTL reuse and crash backoff) and exposes it cleanly to both Agents and plugin tools via `vibex.mcp.callOwnTool`.
- **OS Keychain Credential Isolation**: Your PostgreSQL URI (`databaseUrl`) is stored strictly in your OS Keychain and substituted on the Rust host via `${secret:databaseUrl}`. Plaintext credentials never enter the plugin JS sandbox and no plugin `network` capability is required.
- **Warm QuickJS Background Worker (`bg/worker.js`)**: Runs fast headless Agent tool execution on both Desktop and `vibex-server` with an in-memory 60-second schema & table metadata cache.
- **Strict Read-Only SQL Safety Guard**: Tokenizes SQL (handling single/double quotes, dollar-quoted `$$` strings, and nested comments) to block `DROP`, `DELETE`, `UPDATE`, `INSERT`, `ALTER`, `TRUNCATE`, `GRANT`, `REVOKE`, `CREATE`, mutating CTEs, locking clauses, `EXPLAIN ANALYZE`, and stacked `;` statements — while automatically enforcing `LIMIT` bounds (`maxRows`).
- **4 Guarded Agent Tools**:
  - `plugin__postgres-studio-connector__list_tables` — List schema tables & views (warm-pool cached)
  - `plugin__postgres-studio-connector__describe_table` — Inspect columns, data types, constraints & indexes
  - `plugin__postgres-studio-connector__run_readonly_query` — Execute guarded read-only SQL with auto-`LIMIT`
  - `plugin__postgres-studio-connector__explain_query` — Run safe `EXPLAIN (FORMAT JSON)` without `ANALYZE` side effects
- **Native GPUI Schema & Query Workbench**: Browse and filter tables, inspect columns & indexes, send formatted table schemas into your active Agent session in one click, run read-only SQL with formatted row previews, and inspect live MCP subprocess status (EN / 简体中文 live switching).

## Quick Setup

1. Create a **read-only** PostgreSQL role (recommended) and prepare its connection URI, e.g.:
   `postgresql://readonly_user:password@localhost:5432/mydb`
2. In Vibex, open **Config Center → Plugins → PostgreSQL Studio Connector → Settings**.
3. Paste the URI into **PostgreSQL Connection URI** (`databaseUrl`), optionally adjust `defaultSchema` / `maxRows` / `strictReadOnly`, and click **Save**.
4. Open **PostgreSQL Studio** in the right activity rail — or ask any Agent: *"Inspect the `public` schema and draft a safe index migration for our slowest query."*

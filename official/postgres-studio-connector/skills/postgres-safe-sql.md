---
name: postgres-safe-sql
description: Safely inspect PostgreSQL schemas, run guarded read-only SQL queries, and analyze execution plans using the official Vibex PostgreSQL Studio Connector.
---

# PostgreSQL Safe Read-Only SQL Workflow

When exploring database schemas, diagnosing slow queries, verifying data invariants, or drafting SQL migrations against a connected PostgreSQL database, always use the guarded tools exposed by `vibex-ai.postgres-studio-connector`:

- `plugin__postgres-studio-connector__list_tables`: List tables and views in a schema (cached in the warm QuickJS pool; pass `refresh: true` after running migrations).
- `plugin__postgres-studio-connector__describe_table`: Inspect columns, data types, defaults, nullability, primary/foreign keys, and indexes before writing any query or migration.
- `plugin__postgres-studio-connector__run_readonly_query`: Execute a single read-only `SELECT` / `WITH` / `SHOW` / `VALUES` / `TABLE` query. The connector enforces a strict SQL guard and automatically bounds rows with `LIMIT`.
- `plugin__postgres-studio-connector__explain_query`: Inspect the query planner output via `EXPLAIN (FORMAT JSON)` without `ANALYZE` side effects.

## Guardrails & Best Practices

1. **Inspect schema first**: Call `list_tables` and `describe_table` before guessing table or column names.
2. **Keep queries strictly read-only**: Never attempt `INSERT`, `UPDATE`, `DELETE`, `DROP`, `ALTER`, `TRUNCATE`, `GRANT`, `REVOKE`, `CREATE`, locking clauses (`FOR UPDATE`), or stacked `;` statements against the read-only connector.
3. **Prefer selective projections and explicit `LIMIT`**: Filter on indexed columns and avoid `SELECT *` on wide tables.
4. **Analyze plans without side effects**: Use `explain_query` to verify index usage (`Index Scan` / `Index Only Scan`) and check for unexpected `Seq Scan` hotspots before proposing new indexes.
5. **Never ask users for raw credentials in chat**: `databaseUrl` lives strictly inside Vibex's OS Keychain and is injected into the `postgres-mcp` `stdio` subprocess by the Rust host. If missing, direct the user to **Config Center -> Plugins -> PostgreSQL Studio Connector -> Settings**.

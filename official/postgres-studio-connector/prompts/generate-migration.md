# Generate Safe PostgreSQL Migration

Inspect the live PostgreSQL schema and draft a safe, reversible migration aligned with the codebase:

1. Call `plugin__postgres-studio-connector__list_tables` to verify the target schema and existing tables.
2. Call `plugin__postgres-studio-connector__describe_table` on every table affected by the requested change to inspect exact column types, defaults, constraints, and indexes.
3. Cross-check the live schema against the repository's ORM models / SQL migration directory.
4. Draft a migration with:
   - **Forward SQL (`up`)**: Idempotent where practical (`IF NOT EXISTS`), zero-downtime considerations (e.g., `CREATE INDEX CONCURRENTLY`, adding nullable columns before backfilling, `NOT VALID` constraints before `VALIDATE CONSTRAINT`).
   - **Rollback SQL (`down`)**: Clean, minimal reversal steps.
   - **Verification Queries**: Read-only `SELECT` / `EXPLAIN` checks to verify the migration after applying it.
5. Do **not** execute DDL against the live database — present the migration file diff and verification plan for review.

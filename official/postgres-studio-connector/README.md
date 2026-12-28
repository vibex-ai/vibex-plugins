# PostgreSQL

Browse PostgreSQL tables, run read-only SQL queries, and ask your Agent to inspect schemas, explain slow queries, and draft safe migrations right inside Vibex.

## What you can do

- **Explore your schema**: Search tables and views, inspect column types, constraints, and indexes, and send table details to your Agent in one click.
- **Query safely**: Run SQL in the right sidebar and preview results in a table. Read-only protection is on by default—destructive changes are blocked and results are automatically limited.
- **Work with your Agent**: Try asking:
  - *"Show me the columns and indexes on the users table"*
  - *"Explain why this query is slow and suggest how to optimize it"*

## Getting started

1. Create a **read-only** database user and copy its connection URL, for example:
   `postgresql://readonly_user:password@localhost:5432/mydb`
2. Open **Settings → Plugins → PostgreSQL → Configure**, paste your connection URL (`databaseUrl`), and adjust `defaultSchema`, `maxRows`, or `strictReadOnly` if needed.
3. Click the **PostgreSQL** icon in the right sidebar to get started.

> **Security**: Your connection URL is stored in your OS keychain and is never exposed in plain text to the plugin.

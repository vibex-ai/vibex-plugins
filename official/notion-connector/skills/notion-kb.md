---
name: notion-kb
description: Search, read, create, and append structured documentation in Notion using the official Vibex Notion Connector tools.
---

# Notion Knowledge Base Workflow

When the user asks to look up specs, product requirements, runbooks, meeting notes, or save engineering summaries to Notion, use the zero-dependency Notion Connector tools exposed by Vibex:

- `plugin__notion-connector__search_pages`: Search pages and databases in the connected Notion workspace by keyword. Always call this first to find the exact `pageId` before reading or appending.
- `plugin__notion-connector__get_page`: Fetch a Notion page's title, URL, last-edited timestamp, and full body rendered cleanly as Markdown.
- `plugin__notion-connector__create_page`: Create a new Notion page under a specified `parentPageId` (or the user's configured default parent page) with a `title` and structured `markdown` body.
- `plugin__notion-connector__append_blocks`: Append new Markdown sections, checklists, or code blocks to an existing Notion page without overwriting earlier content.

## Best Practices

1. **Search before creating**: Run `search_pages` first to avoid duplicating existing RFCs, specs, or runbooks.
2. **Cite cleanly**: When answering questions grounded in a Notion page, mention the page title and link (`url`) returned by `get_page`.
3. **Structured Markdown**: Format `create_page` and `append_blocks` content with clear headings (`#`, `##`, `###`), bullet lists (`- `), checklists (`- [ ] `), and fenced code blocks (` ``` `) so the connector converts them into native Notion blocks cleanly.
4. **Never ask for raw tokens**: Credentials live exclusively in Vibex's OS Keychain and are injected by the Rust host proxy (`api.notion.com`). If a tool reports missing credentials, guide the user to **Config Center → Plugins → Notion Connector → Settings** to paste an Internal Integration Token or click **Connect Notion (OAuth)**.

# Notion Connector

Official zero-dependency Notion knowledge base connector for **Vibex** (`v0.2.0`). Search, read, create, and append Notion pages directly inside Vibex's native GPUI Right Rail, pop out an independent floating reader, send any Notion page into your active Agent session in one click, and run 4 pure-JS Notion Agent tools at sub-millisecond warm latency via Vibex's pooled QuickJS background worker (`bg/worker.js`) on both Desktop and headless `vibex-server`.

## Highlights

- **Dedicated Warm QuickJS Background Worker (`bg/worker.js`)**: Runs headless Agent tool calls (`search_pages`, `get_page`, `create_page`, `append_blocks`) on `@vibex-ai/api` without mounting UI, complete with a 60-second in-memory page/block TTL cache (auto-invalidated on writes) across Desktop and `vibex-server`.
- **Keychain-Signed Header Proxy Templates**: Plaintext Notion tokens and OAuth credentials stay strictly inside your OS Keychain. Requests pass `Authorization: Bearer ${secret:notionToken}` or `Bearer ${oauth:access_token}` headers resolved exclusively on the Rust host for whitelisted `https://api.notion.com/v1/*` endpoints, with automatic OAuth refresh — secrets never enter the plugin JS sandbox.
- **Dual Authentication**:
  - **1-Step Internal Integration Token**: Paste `ntn_...` / `secret_...` into **Config Center → Plugins → Notion Connector → Settings**.
  - **Notion OAuth 2.0**: Optionally configure OAuth Client ID & Secret and click **Connect Notion** for browser-based authorization with local loopback callback.
- **4 Zero-Dependency Pure-JS Agent Tools** (available automatically to all Agents via `Agent-delegation`):
  - `plugin__notion-connector__search_pages` — Search pages & databases by keyword
  - `plugin__notion-connector__get_page` — Read page metadata and blocks rendered cleanly as Markdown (60s warm-pool cache)
  - `plugin__notion-connector__create_page` — Create structured Notion pages from Markdown
  - `plugin__notion-connector__append_blocks` — Append headings, checklists, quotes, and code blocks
- **Native GPUI Explorer, Floating Reader & Status Bar (`@vibex-ai/ui`)**: Built on Vibex's stable `@vibex-ai/api` and `@vibex-ai/ui` virtual module facades — search pages, pin workspace favorites, preview Markdown natively, pop out a floating reader window, or click **Send to Agent** to inject a Notion spec directly into your active coding session.
- **Command Palette, Skills, Prompts & Hooks**: Includes 4 Command Palette actions, `notion-kb` Agent skill, 2 ready-to-use prompt templates, workspace/session lifecycle hooks, optional official remote MCP server (`https://mcp.notion.com/mcp`), and live 10-language UI.

## Quick Setup (60 Seconds)

1. Open [Notion Integrations](https://www.notion.so/profile/integrations), create a new **Internal Integration**, and copy the token.
2. In Notion, open the target pages/databases → **⋯ → Connections → Connect to** your integration.
3. In Vibex, open **Config Center → Plugins → Notion Connector → Settings**, paste the token into **Internal Integration Token**, and click **Save**.
4. Open the **Notion** icon on the right activity bar — or simply ask any Agent: *"Search Notion for our architecture spec and summarize the acceptance criteria."*

# Notion Connector

Official zero-dependency Notion knowledge base connector for **Vibex**. Search, read, create, and append Notion pages directly inside Vibex's native GPUI Right Rail, pop out an independent floating reader, send any Notion page into your active Agent session in one click, and expose 4 pure-JS Notion tools to every Agent without Node.js or Python subprocesses.

## Highlights

- **Keychain-Signed Host HTTP Proxy**: Plaintext Notion tokens and OAuth credentials stay strictly inside your OS Keychain. The Rust host injects `Authorization: Bearer ...` exclusively for whitelisted `https://api.notion.com/v1/*` requests — secrets never enter the plugin JS sandbox.
- **Dual Authentication**:
  - **1-Step Internal Integration Token**: Paste `ntn_...` / `secret_...` into **Config Center → Plugins → Notion Connector → Settings**.
  - **Notion OAuth 2.0**: Optionally configure OAuth Client ID & Secret and click **Connect Notion** for browser-based authorization with local loopback callback.
- **4 Zero-Dependency Pure-JS Agent Tools** (available automatically to all Agents via `Agent-delegation`):
  - `plugin__notion-connector__search_pages` — Search pages & databases by keyword
  - `plugin__notion-connector__get_page` — Read page metadata and blocks rendered cleanly as Markdown
  - `plugin__notion-connector__create_page` — Create structured Notion pages from Markdown
  - `plugin__notion-connector__append_blocks` — Append headings, checklists, quotes, and code blocks
- **Native GPUI Explorer, Floating Reader & Status Bar**: Search pages, pin workspace favorites, preview Markdown natively, pop out a floating reader window, or click **Send to Agent** to inject a Notion spec directly into your active coding session.
- **Command Palette, Skills, Prompts & Hooks**: Includes 4 Command Palette actions, `notion-kb` Agent skill, 2 ready-to-use prompt templates, workspace/session lifecycle hooks, optional official remote MCP server (`https://mcp.notion.com/mcp`), and live 10-language UI.

## Quick Setup (60 Seconds)

1. Open [Notion Integrations](https://www.notion.so/profile/integrations), create a new **Internal Integration**, and copy the token.
2. In Notion, open the target pages/databases → **⋯ → Connections → Connect to** your integration.
3. In Vibex, open **Config Center → Plugins → Notion Connector → Settings**, paste the token into **Internal Integration Token**, and click **Save**.
4. Open the **Notion** icon on the right activity bar — or simply ask any Agent: *"Search Notion for our architecture spec and summarize the acceptance criteria."*

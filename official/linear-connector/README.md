# Linear Connector

Official zero-dependency Linear issue-tracking connector for **Vibex**. Browse, search, create, comment on, and transition Linear issues inside Vibex's native GPUI Right Rail, inject full issue specifications into your active Agent in one click, receive verified HMAC-SHA256 Linear webhooks, and automatically link git commits to Linear issues.

## Highlights

- **Dual Authentication (OAuth 2.0 PKCE + Personal API Key)**:
  - **Linear OAuth 2.0 PKCE**: Configure `oauthClientId` & `oauthClientSecret` in Settings and click **Connect via Linear OAuth** (uses `Authorization: Bearer ${oauth:access_token}` with automatic token refresh).
  - **1-Step Personal API Key**: Paste your `lin_api_...` key into **Linear Personal API Key** (`apiKey`, uses `Authorization: ${secret:apiKey}`).
  - Credentials stay strictly inside your OS Keychain and are injected only by Vibex's Rust HTTP proxy for `POST https://api.linear.app/graphql`.
- **7 Pure-JS Agent Tools** (running on Desktop views and warm QuickJS background workers on `vibex-server` with cached teams & workflow states):
  - `plugin__linear-connector__list_issues` — Search and filter issues by keyword, team key, state, or assignee
  - `plugin__linear-connector__get_issue` — Fetch full description, labels, git `branchName`, and comments
  - `plugin__linear-connector__create_issue` — Create issues with team resolution, Markdown body, and priority
  - `plugin__linear-connector__update_issue_state` — Transition issues across team workflow states
  - `plugin__linear-connector__add_comment` — Post Markdown progress comments
  - `plugin__linear-connector__on_git_commit` — Detect Linear IDs (e.g. `ENG-123`) on `git.committed` and auto-comment when enabled
  - `plugin__linear-connector__handle_webhook` — Persist verified `linear-signature` (HMAC-SHA256) webhooks
- **Native GPUI Issue Panel & Status Bar**: Search and filter by team, create new issues inline, read descriptions and comments in native Markdown, send issues to your active Agent in one click, and inspect tool & webhook logs with Light/Dark theme and EN/zh-CN/zh-TW/ja live switching.

## Quick Setup

1. **Option A (Personal API Key)**: Open Linear → **Settings → Account → Security & Access**, create a Personal API Key, and paste it into **Config Center → Plugins → Linear Connector → Settings → Linear Personal API Key**.
2. **Option B (OAuth 2.0 PKCE)**: Create an OAuth application in Linear, save `oauthClientId` & `oauthClientSecret` in Settings, and click **Connect via Linear OAuth** in the Linear panel.
3. Optionally configure **Default Team Key** (e.g. `ENG`), **Auto-Comment on Git Commits**, and **Webhook Signing Secret** (`POST /webhooks/plugins/linear-connector/linear-events`).
4. Open the **Linear** panel on the right activity bar — or ask any Agent: *"Fetch ENG-123 from Linear and implement the fix."*

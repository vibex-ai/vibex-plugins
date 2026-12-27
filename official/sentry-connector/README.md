# Sentry Connector

Official zero-dependency Sentry error-tracking connector for **Vibex**. Triage production issues from **Sentry Cloud** or **Self-Hosted Sentry** directly in Vibex's native GPUI Right Rail, inspect formatted stacktraces and breadcrumbs, send full crash context to your active Agent in one click, receive real-time HMAC-SHA256 webhooks, and run scheduled background polling.

## Highlights

- **Sentry Cloud & Self-Hosted Support**: Works out of the box with `https://sentry.io` (and regional Sentry Cloud URLs) as well as enterprise Self-Hosted Sentry instances via the configurable `baseUrl` setting (`privateHosts: ["${setting:baseUrl}"]`).
- **Zero Plaintext Secret Leakage**: `authToken` and `webhookSecret` are stored strictly in your OS Keychain and injected by Vibex's Rust HTTP proxy (`Authorization: Bearer ${secret:authToken}`). Plaintext secrets never enter the QuickJS sandbox.
- **6 Pure-JS Agent Tools** (running on both Desktop views and headless warm QuickJS workers on `vibex-server`):
  - `plugin__sentry-connector__list_issues` — Query issues by organization, project, status, and Sentry search syntax
  - `plugin__sentry-connector__get_issue_events` — Retrieve full issue metadata, formatted stacktrace frames, tags, breadcrumbs, culprit, and release
  - `plugin__sentry-connector__resolve_issue` — Resolve, ignore, or reopen an issue
  - `plugin__sentry-connector__add_comment` — Post triage notes and fix summaries to the Sentry issue timeline
  - `plugin__sentry-connector__poll_new_issues` — Deduplicated polling across KV storage and warm worker cache
  - `plugin__sentry-connector__handle_webhook` — Normalize and persist verified Sentry webhook alerts
- **Real-Time Webhooks & Scheduled Polling**: Declares `sentry-events` (`sentry-hook-signature`, HMAC-SHA256) and an opt-in `poll-unresolved-issues` schedule (every 300s).
- **Native GPUI Triage Panel & Status Bar**: Issue list with level badges and event counts, stacktrace Markdown reader, one-click **Send to Agent to Fix**, one-click **Resolve**, live tool & alert logs, Light/Dark theme sync, and live EN/zh-CN/zh-TW/ja switching.

## Quick Setup

1. In Sentry, create a **User Auth Token** or **Internal Integration** with `project:read`, `event:read`, and `event:write` scopes.
2. In Vibex, open **Config Center → Plugins → Sentry Connector → Settings**:
   - Paste your token into **Sentry Auth Token** (`authToken`).
   - Enter your **Organization Slug** (and optional **Project Slug**).
   - For Self-Hosted Sentry, set **Sentry Base URL** (for example `https://sentry.corp.local`).
   - Optionally paste your Internal Integration Client Secret into **Webhook Client Secret** (`webhookSecret`) to enable inbound webhooks at `POST /webhooks/plugins/sentry-connector/sentry-events`.
3. Open the **Sentry** panel on the right activity bar — or ask any Agent: *"List our latest unresolved Sentry errors and diagnose the top crash."*

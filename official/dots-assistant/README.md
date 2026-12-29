# Dots

Connect your primary [ChatGPT Dot](https://chatgpt.com/dots) into Vibex Bot Space for direct text conversations, proactive updates, and local Bot handoffs.

## What you can do

- **Mirror your primary Dot**: Sync message history, commentary notes, and replies into a Bot Space conversation with automatic echo deduplication.
- **Delegate from local Bots**: Mention `@Dots` inside a local Bot thread or Bot Room to hand off bounded text briefs without exposing local workspaces or secrets.
- **Reuse existing ChatGPT sign-in**: Automatically reuses your authenticated Codex CLI ChatGPT session (or accepts an optional keychain-stored token in plugin settings).

## Getting started

1. Ensure you are signed into ChatGPT via `codex login` (or configure `accessToken` + `chatgptAccountId` in **Settings → Plugins → Dots → Configure**).
2. Install **Dots** from **Settings → Plugins → Discover**.
3. Open **Bot Space**, click **`+` → Connect Cloud Assistant**, select **Dots**, and click **Connect Dots**.

> **Security**: All API requests are pinned strictly to `https://chatgpt.com/backend-api/*` with redirects disabled so auth tokens can never leak to another host. This plugin requests zero local workspace, Git, or terminal permissions.

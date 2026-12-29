# Muse

Connect your [Muse](https://muse.ai) cloud assistant into Vibex Bot Space with full thread management, image and file sync, outbound egress approvals inside **Needs you**, and VM sleep-aware background polling.

## What you can do

- **Zero manual CLI setup**: On first connect, the plugin automatically downloads and SHA-256-verifies the pinned `mused v0.3.1` companion binary into an isolated cache directory and launches browser sign-in when needed.
- **Real-time streaming replies**: Streams token-by-token responses, reasoning commentary, live plan checklists, context compaction notices, and tool progress over `mused v0.3.1`'s ACP delta stream while reconciling seamlessly with conversation history.
- **Create & switch threads**: Sync your primary Muse conversation and spin up new cloud threads directly from Bot Space.
- **Images & file attachments**: Send images (including image-only messages) directly into your Muse session's upload workspace and download remote files safely inside an isolated per-account directory.
- **Egress approvals in Needs you**: Review and allow/deny Muse's external network requests (`Allow once`, `Always allow`, `Deny`) right inside Vibex.
- **Sleep-aware polling**: Automatically checks whether your Muse VM is asleep before polling so idle background checks never wake your cloud VM unnecessarily.

## Getting started

1. Install **Muse** from **Settings → Plugins → Discover** (under **Bot Extensions**).
2. Open **Bot Space**, click **`+` → Connect Cloud Assistant**, select **Muse**, and click **Connect Muse**.
3. The plugin automatically fetches and verifies `mused v0.3.1` (macOS, Linux, Windows) and opens your browser to sign in to Muse. (You can optionally set `musedPath` in plugin settings to use a custom local binary.)

> **Security**: Each Muse account stores its sign-in and media files strictly inside `<vibex_home>/cloud-assistants/<account_id>/` with local workspace and desktop control tools disabled (`MUSED_DESKTOP_TOOLS=0`), ensuring zero access to your local project workspaces, Git repositories, desktop, or model credentials.

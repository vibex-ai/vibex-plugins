# Manus

Connect your Manus account into Vibex Bot Space via Manus Open API v2 so you can chat directly, track subtasks, handle confirmations inside **Needs you**, and hand off non-coding work from local Bots.

## What you can do

- **Mirror conversations & subtasks**: Sync your primary Manus thread and secondary assistants, with collapsible subtask activity cards and proactive updates.
- **Unified approvals**: Binary action confirmations surface in Vibex **Needs you** (`Allow once` / `Deny`), while interactive prompts link straight to the Manus web app.
- **Cross-Bot handoffs**: Mention `@Manus` from a local coding Bot (or Bot Room) to delegate deep research and external workflows without exposing local files or secrets.

## Getting started

1. Install **Manus** from **Settings → Plugins → Discover**.
2. Open **Bot Space**, click **`+` → Connect Cloud Assistant**, and select **Manus**.
3. Create an API key at [manus.im/app#settings/developers](https://manus.im/app#settings/developers) and paste it into the dialog.

> **Security**: Only messages you explicitly send are transmitted to `api.manus.ai`. Your API key stays in the OS keychain, and this plugin requests zero local workspace, Git, or terminal permissions.

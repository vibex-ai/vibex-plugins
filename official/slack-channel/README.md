# Slack IM Channel

Official bidirectional **Slack IM Channel** plugin for **Vibex**, showcasing `contributes.imChannels` (`PluginImAdapter`), HMAC-verified Events webhooks, Slack Block Kit interactive buttons, optional Desktop polling fallback, pure-JS Agent Tools, and a native GPUI Slack Console + Status Bar indicator.

## Highlights

- **First-Class Bidirectional IM Channel (`contributes.imChannels`)**:
  - Registers `slack` directly into Vibex's `ImChannelService` via `PluginImAdapter` without hardcoding providers in core.
  - **Outbound (`slack_im_outbound`)**: Supports `send_text`, `send_markdown` (Markdown -> Slack `mrkdwn` conversion), `edit_text` (`chat.update`), `create_thread`, `answer_callback`, and renders Vibex interactive buttons as native Slack **Block Kit `actions`** buttons.
  - **Health Probe (`slack_im_probe`)**: Calls `POST https://slack.com/api/auth.test` via host-proxied Keychain credentials and reports `botName` and workspace `accountLabel`.
  - **Inbound Webhook (`slack-events` -> `slack_webhook_ingest`)**: Verifies HMAC-SHA256 signatures via `signingSecret` on `POST /webhooks/plugins/slack-channel/slack-events`, handles Slack `url_verification`, filters out bot echoes, and emits normalized `imInboundEvents` straight into `ImChannelService::ingest_plugin_inbound`.
  - **Optional Polling Fallback (`poll-slack-mentions`)**: Disabled by default (`enabledByDefault: false`, 120s cadence); Desktop users without a public webhook URL can enable it in Settings to poll `defaultChannelId` cleanly.
- **Zero Plaintext Credential Leakage**: Both `botToken` (`xoxb-...`) and `signingSecret` stay exclusively in your OS Keychain; the Rust host injects `Authorization: Bearer ${secret:botToken}` only for `https://slack.com/api/*`.
- **Agent Tools**: `list_channels`, `read_channel_history`, `post_message` (plus the IM bridge tools `slack_im_outbound`, `slack_im_probe`, `slack_webhook_ingest`, `poll_slack_mentions`).
- **Native GPUI Console & Status Bar**: Test Bot Connection, browse channels & recent messages/threads, compose & send quick replies, click **Send Thread to Agent**, and switch live between EN and 中文.

## Setup Guide

1. Create a Slack App at [api.slack.com/apps](https://api.slack.com/apps), add Bot Token Scopes (`chat:write`, `channels:read`, `groups:read`, `channels:history`, `groups:history`, `im:history`, `im:read`), install to your workspace, and copy the **Bot User OAuth Token** (`xoxb-...`) and **Signing Secret**.
2. In Vibex, open **Config Center → Plugins → Slack IM Channel → Settings**:
   - Paste `botToken` and `signingSecret` (stored in OS Keychain).
   - Optionally set `defaultChannelId` (e.g. `C01234567`).
3. Enable bidirectional IM chat in **Settings → Connections → IM Channels → Plugin connector → Slack**.
4. Point your Slack webhook / forwarder to `POST /webhooks/plugins/slack-channel/slack-events` on `vibex-server` (or enable the `poll-slack-mentions` schedule for local Desktop-only use).

# Slack

Connect Slack with Vibex: chat with Vibex directly from Slack, or browse channels and send quick updates from the right sidebar.

## What you can do

- **Collaborate from Slack**: Message Vibex in channels or DMs and get formatted replies with quick-action buttons.
- **Read and send from the sidebar**: Browse channels and threads without switching windows, forward discussions to your Agent, or ask your Agent to summarize channel updates.
- **Check connection status**: See at a glance whether your bot is connected and run a quick connection test.

## Getting started

1. Go to [api.slack.com/apps](https://api.slack.com/apps), create a Slack app, grant bot scopes (`chat:write`, `channels:read`, `groups:read`, `channels:history`, `groups:history`, `im:history`), install it to your workspace, and copy the **Bot User OAuth Token** (`xoxb-...`) and **Signing Secret**.
2. Open **Settings → Plugins → Slack → Configure**, save `botToken` and `signingSecret`, and optionally set a default channel ID (`defaultChannelId`, e.g. `C01234567`).
3. Go to **Settings → Connections → IM Channels → Plugin Connectors → Slack** to enable the channel.
4. Choose how to receive incoming messages:
   - **With a public server (recommended)**: Point Slack Events Webhook to `POST /webhooks/plugins/slack-channel/slack-events`.
   - **Desktop only**: Enable scheduled polling for your default channel (every 2 minutes) in plugin settings.

> **Security**: Tokens and secrets are stored in your OS keychain and never exposed in plain text to the plugin.

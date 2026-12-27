---
name: slack-bridge
description: Browse Slack channels, inspect thread discussions, post formatted updates, and operate bidirectional Slack IM chat through the official Vibex Slack IM Channel plugin.
---

# Slack Channel & Bidirectional IM Workflow

Use the official Vibex Slack IM Channel tools whenever a user wants to check engineering discussions, summarize a Slack thread, post status updates, or verify the bidirectional Slack IM channel bridge.

## Available Tools

- `plugin__slack-channel__list_channels`: Discover accessible public and private Slack channels (`id`, `name`, `isPrivate`, `isMember`, `topic`).
- `plugin__slack-channel__read_channel_history`: Read recent channel messages or pass `threadTs` to pull every reply in a specific Slack thread.
- `plugin__slack-channel__post_message`: Send a formatted Markdown update to a Slack channel or reply inside a thread (`threadTs`).
- `plugin__slack-channel__slack_im_probe`: Verify Slack Bot Token authentication via `auth.test` and return workspace + bot identity.
- `plugin__slack-channel__slack_im_outbound` / `slack_webhook_ingest` / `poll_slack_mentions`: Managed automatically by Vibex's `PluginImAdapter`, webhook receiver, and optional polling schedule for bidirectional IM chat.

## Best Practices

1. **Discover before reading**: Call `list_channels` first if you do not have the exact Slack channel ID (e.g. `C01234567`).
2. **Thread hygiene**: When responding to an ongoing discussion, always pass `threadTs` so updates stay cleanly grouped in the Slack thread.
3. **Confirm before posting**: Unless the user explicitly instructed you to post to Slack, show the drafted message and target channel before calling `post_message`.
4. **Never ask for raw tokens**: `botToken` and `signingSecret` live strictly in Vibex's OS Keychain and are injected by the Rust host proxy for `https://slack.com/api/*`. If credentials are missing, guide the user to **Config Center → Plugins → Slack IM Channel → Settings**.

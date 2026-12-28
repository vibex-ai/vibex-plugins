# Sentry

View Sentry errors and stack traces inside Vibex, hand fixes straight to your Agent, and resolve issues once they're fixed. Supports both Sentry Cloud and self-hosted instances.

## What you can do

- **Spot errors quickly**: Filter issues by project, status, or search query, and review severity, event counts, stack traces, and releases.
- **Send bugs to your Agent**: Forward error details and stack traces to your current session so your Agent can pinpoint the cause and propose a fix.
- **Close the loop**: Mark issues as resolved or ignored, or add investigation notes right from the sidebar.
- **Stay notified**: Receive real-time webhook alerts or turn on periodic checks for new unresolved issues.

## Getting started

1. Create a Sentry **Auth Token** with `project:read`, `event:read`, and `event:write` permissions.
2. Open **Settings → Plugins → Sentry → Configure**:
   - Paste your token (`authToken`) and enter your organization slug (`organization`) and optional project slug (`project`).
   - If you use self-hosted Sentry, update `baseUrl` to your instance URL.
   - To receive live alerts, set `webhookSecret` and point Sentry webhooks to `POST /webhooks/plugins/sentry-connector/sentry-events`.
3. Click the **Sentry** icon in the right sidebar, or ask your Agent: *"List the current unresolved Sentry issues and explain what's causing them."*

> **Security**: Your auth token is stored in your OS keychain and never exposed in plain text to the plugin.

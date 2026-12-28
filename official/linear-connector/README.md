# Linear

Browse, create, update, and comment on Linear issues inside Vibex, send issue context straight to your Agent, and automatically link issues when you commit code.

## What you can do

- **Manage issues without switching apps**: Filter by team, status, or assignee, inspect descriptions, labels, suggested branch names, and comments, and create new issues inline.
- **Hand off tasks to your Agent**: Send an issue straight to your current session so your Agent can implement it against the acceptance criteria.
- **Auto-link commits**: When enabled, git commits that mention an issue key (like `ENG-123`) automatically post a comment on that issue.

## Getting started

Open **Settings → Plugins → Linear → Configure** and choose how to sign in:

- **Option 1 — API Key (quickest)**: In Linear, go to **Settings → Account → Security & Access**, create an API key (`lin_api_...`), and paste it into `apiKey`.
- **Option 2 — Browser OAuth**: Enter your Linear OAuth app's `oauthClientId` and `oauthClientSecret`, then click the connect button in the Linear panel.

Optionally set a default team key (e.g. `ENG`), enable automatic commit comments, or configure a webhook secret pointing to `POST /webhooks/plugins/linear-connector/linear-events`.

> **Security**: All credentials are stored in your OS keychain and never exposed in plain text to the plugin.

# Notion

Search, read, create, and update Notion pages right inside Vibex so you don't have to keep switching back to your browser while coding.

## What you can do

- **Look up docs as you code**: Search pages, bookmark favorites in the right sidebar, and pop any page into a floating reader window.
- **Send context to your Agent**: Forward a spec or note straight into your current Agent session in one click.
- **Let your Agent write to Notion**: Try asking:
  - *"Find the login flow doc in Notion"*
  - *"Save our debugging summary as a new Notion page"*
  - *"Append today's action items to the meeting notes page"*

## Getting started

1. Go to [Notion Integrations](https://www.notion.so/profile/integrations), create an internal integration, and copy the token (`ntn_...` or `secret_...`).
2. Open the Notion page(s) you want Vibex to access, click **⋯ → Connections**, and add your integration.
3. Open **Settings → Plugins → Notion → Configure**, paste the token, and save. (You can also add an OAuth Client ID / Secret to sign in via browser.)
4. Click the **Notion** icon in the right sidebar to get started.

> **Security**: Your Notion token is stored in your OS keychain and never exposed in plain text to the plugin.

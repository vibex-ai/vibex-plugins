# Jira & Confluence

Bring Jira issues and Confluence docs into Vibex. Works with both self-hosted instances (Server / Data Center) and Atlassian Cloud.

## What you can do

- **Track and update issues**: Search by keyword, project, or JQL, view descriptions, comments, and subtasks, transition statuses, and leave comments.
- **Read Confluence docs**: Search and read formatted wiki pages, and send specs or issue details straight to your Agent.
- **Work with your Agent**: Try asking:
  - *"Fetch PROJ-123 and summarize the latest comments"*
  - *"Move this issue to In Progress and add a short status note"*
  - *"Find the release rollback guide in Confluence"*

## Getting started

Open **Settings → Plugins → Jira & Confluence → Configure**:

- **Self-hosted (Server / Data Center)**
  1. Keep **Deployment Mode** set to `server_dc`.
  2. Enter your Jira URL (e.g. `https://jira.corp.internal`) and, if separate, your Confluence URL.
  3. Paste your personal access token (`jiraToken`), save, and approve access to your internal host when prompted.

- **Atlassian Cloud**
  1. Switch **Deployment Mode** to `cloud`.
  2. Enter your Jira URL (e.g. `https://your-site.atlassian.net`). Leave the Confluence URL blank to use `/wiki` automatically.
  3. Add your credentials and save. Optionally set a default project key and Confluence space.

> **Security**: Credentials are stored in your OS keychain, and private hosts are only accessed after you approve them.

# Jira & Confluence Connector

Official zero-dependency **Jira & Confluence** connector for **Vibex**, engineered for both **Enterprise Private LAN (Jira / Confluence Server & Data Center)** and **Atlassian Cloud**.

## Highlights

- **Dual Deployment Support (Private LAN + Cloud)**:
  - **Server / Data Center (`server_dc`)**: Uses Jira REST API v2 and Confluence REST API with Personal Access Token (`Authorization: Bearer ${secret:jiraToken}`), powered by Vibex's user-approved `privateHosts` (`${setting:jiraBaseUrl}`, `${setting:confluenceBaseUrl}`) and optional internal HTTP support (`allowInsecureHttp: true`). Cloud instance metadata endpoints (`169.254.169.254`, etc.) remain unconditionally blocked by the Rust host.
  - **Atlassian Cloud (`cloud`)**: Uses Jira REST API v3 (with automatic ADF conversion) and Confluence `/wiki/rest/api/` over whitelisted `*.atlassian.net` with Keychain-stored Basic Auth (`Basic ${secret:atlassianBasicAuth}`) or Bearer PAT.
- **Zero Plaintext Credential Leakage**: Secrets live exclusively in your OS Keychain and are resolved on the Rust host across both Desktop and headless `vibex-server`.
- **6 Pure-JS Agent Tools** (powered by warm QuickJS background worker `bg/worker.js` with query cache):
  - `plugin__jira-confluence-connector__search_jira_issues` — JQL & project search
  - `plugin__jira-confluence-connector__get_jira_issue` — Full issue detail, clean text/ADF description, comments & subtasks
  - `plugin__jira-confluence-connector__transition_jira_issue` — Case-insensitive workflow transition
  - `plugin__jira-confluence-connector__add_jira_comment` — Auto-formats plain v2 string or Cloud v3 ADF comment
  - `plugin__jira-confluence-connector__search_confluence_pages` — CQL search with optional space filter
  - `plugin__jira-confluence-connector__get_confluence_page` — Clean XHTML storage-to-Markdown conversion
- **Native GPUI Right-Rail Panel**: Browse Jira issues, inspect descriptions & comments, post comments, preview Confluence pages in Markdown, send any issue or doc directly to your active Agent, and inspect Cloud vs Private LAN connection status with live EN / 中文 switching.

## Quick Setup

### Enterprise Private LAN (Jira / Confluence Server & Data Center)
1. Open **Config Center → Plugins → Jira & Confluence Connector → Settings**.
2. Keep **Deployment Mode** set to `server_dc`.
3. Set **Jira Base URL** (e.g. `https://jira.corp.internal` or `http://10.0.1.20:8080`) and optional **Confluence Base URL** (e.g. `https://wiki.corp.internal`).
4. Paste your Jira/Confluence **Personal Access Token (PAT)** into `jiraToken` and save.
5. Approve the private host permission prompt when enabling the plugin.

### Atlassian Cloud
1. Set **Deployment Mode** to `cloud`.
2. Set **Jira Base URL** to `https://<your-site>.atlassian.net` (leave **Confluence Base URL** blank to auto-resolve `<jiraBaseUrl>/wiki`).
3. Encode `you@company.com:your_api_token` as Base64 and save it in **Atlassian Cloud Basic Auth** (`atlassianBasicAuth`).
4. Open the **Jira & Confluence** icon in the right rail or ask any Agent to inspect a ticket such as `ENG-101`.

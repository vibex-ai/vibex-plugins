---
name: jira-confluence-enterprise
description: Search, inspect, transition, and comment on Jira issues and read Confluence documentation across Atlassian Cloud and self-hosted Enterprise LAN Server/Data Center instances.
---

# Jira & Confluence Enterprise Workflow

Use the official zero-dependency Jira & Confluence Connector tools exposed by Vibex whenever a task references a Jira issue key (e.g. `ENG-412`, `CORE-88`) or internal Confluence architecture docs, RFCs, or runbooks.

## Available Tools

- `plugin__jira-confluence-connector__search_jira_issues`: Run JQL searches or filter by `projectKey` to discover issues, sprint backlogs, and blockers.
- `plugin__jira-confluence-connector__get_jira_issue`: Retrieve full issue context — summary, status, priority, assignee, clean text description (auto-converted from Jira Cloud ADF or Server/DC v2 text), comments, and subtasks.
- `plugin__jira-confluence-connector__transition_jira_issue`: Advance an issue through its Jira workflow by transition name (case-insensitive lookup against live `/transitions`).
- `plugin__jira-confluence-connector__add_jira_comment`: Post progress notes, root-cause analysis, or PR/verification summaries (automatically formatted for Jira Server/DC v2 or Cloud v3 ADF).
- `plugin__jira-confluence-connector__search_confluence_pages`: Query Confluence documentation with CQL keyword and optional `spaceKey` filtering.
- `plugin__jira-confluence-connector__get_confluence_page`: Fetch a Confluence page by `pageId` with XHTML storage tags cleanly converted to readable Markdown.

## Operating Rules

1. **Read before modifying code**: Whenever the user gives a Jira key or links a Confluence spec, call `get_jira_issue` and/or `search_confluence_pages` + `get_confluence_page` first to gather exact acceptance criteria, edge cases, and discussion comments.
2. **Confirm workflow mutations**: Before calling `transition_jira_issue` or `add_jira_comment`, summarize what you are about to update unless the user explicitly requested the update.
3. **Zero credential leakage**: Never ask the user to paste tokens into chat. All PATs (`jiraToken`) and Cloud Basic credentials (`atlassianBasicAuth`) remain strictly inside Vibex's OS Keychain and are injected by the Rust HTTP proxy. If a tool reports missing settings or credentials, guide the user to **Config Center → Plugins → Jira & Confluence Connector → Settings**.
4. **Private LAN safety**: Self-hosted Server/Data Center URLs (`jiraBaseUrl`, `confluenceBaseUrl`) are accessed through Vibex's approved `privateHosts` policy; cloud metadata endpoints remain unconditionally blocked by the host.

# Implement Jira Ticket End-to-End

Ground your implementation in the live Jira issue and any linked Confluence specification before editing files:

1. Call `plugin__jira-confluence-connector__get_jira_issue` with the provided `issueKey` (or search via `plugin__jira-confluence-connector__search_jira_issues` if only a keyword was given).
2. If the issue references a design doc, RFC, or runbook, call `plugin__jira-confluence-connector__search_confluence_pages` and `plugin__jira-confluence-connector__get_confluence_page` to read the specification.
3. Summarize the requirements, acceptance criteria, subtasks, and relevant comment decisions, then inspect the active repository to draft a concrete implementation plan.
4. Implement the changes and run the relevant tests/checks in the workspace.
5. When requested, call `plugin__jira-confluence-connector__add_jira_comment` with a concise summary of the fix and verification results, and optionally `plugin__jira-confluence-connector__transition_jira_issue` to move the ticket to the target workflow status (e.g. `In Review` or `Done`).

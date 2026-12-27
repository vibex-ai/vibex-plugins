# Implement Linear Issue

Fetch and implement the requested Linear issue cleanly in the active Vibex workspace:

1. Call `plugin__linear-connector__get_issue` (or `plugin__linear-connector__list_issues` if no identifier was supplied) to read the issue title, acceptance criteria, comments, labels, and suggested git `branchName`.
2. Summarize your implementation plan and verify all affected files in the current workspace.
3. Optionally transition the issue to `"In Progress"` via `plugin__linear-connector__update_issue_state`.
4. Implement the requested change cleanly, add or update tests, and run the relevant test suite.
5. Report verification results and offer to post a concise summary comment with `plugin__linear-connector__add_comment` and update the Linear issue state.

---
name: linear-workflow
description: Search, inspect, create, transition workflow states, and comment on Linear issues using the official Vibex Linear Connector tools.
---

# Linear Engineering Workflow

When the user asks to inspect a Linear ticket (for example `ENG-123`), plan or implement work from Linear, file a follow-up issue, or update ticket status, use the zero-dependency Linear Connector tools exposed by Vibex:

- `plugin__linear-connector__list_issues`: Query issues by keyword, `teamKey`, `stateName`, `assigneeOnly`, and `limit`.
- `plugin__linear-connector__get_issue`: Fetch full issue details including description, priority, workflow state, labels, suggested git `branchName`, URL, and recent comments.
- `plugin__linear-connector__create_issue`: Create a new Linear issue in `teamKey` (or `defaultTeamKey`) with title, Markdown description, and priority (`0`-`4`).
- `plugin__linear-connector__update_issue_state`: Move an issue to a target workflow state name (for example `"In Progress"`, `"In Review"`, or `"Done"`).
- `plugin__linear-connector__add_comment`: Post a concise implementation update, verification summary, or commit/PR link to the issue.
- `plugin__linear-connector__on_git_commit`: Parse Linear identifiers (`[A-Z]{2,10}-\d+`) from commit messages and post commit notes when `autoCommentOnCommit` is enabled.
- `plugin__linear-connector__handle_webhook`: Normalize and store verified Linear webhook deliveries.

## Best Practices

1. **Read full context before coding**: Call `get_issue` to review acceptance criteria, labels, comments, and Linear's suggested `branchName`.
2. **Keep ticket state accurate**: Transition the issue to `"In Progress"` when starting implementation (when appropriate) and post a clear summary via `add_comment` once tests pass.
3. **Reference identifiers in commits**: Include the Linear identifier (such as `ENG-123`) in commit messages so the `git.committed` hook can automatically link progress when enabled.
4. **Never ask for raw API keys or OAuth tokens**: Credentials remain strictly in Vibex's OS Keychain and are injected only by the Rust HTTP proxy (`https://api.linear.app/graphql`). If credentials are missing, direct the user to **Config Center → Plugins → Linear Connector → Settings** or the **Connect via Linear OAuth** button.

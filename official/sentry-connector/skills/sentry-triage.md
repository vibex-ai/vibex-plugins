---
name: sentry-triage
description: Triage production errors, inspect stacktraces and breadcrumbs, comment on investigations, and resolve issues in Sentry Cloud or Self-Hosted Sentry using the official Vibex Sentry Connector tools.
---

# Sentry Production Triage Workflow

When the user asks to investigate a production crash, inspect a Sentry alert, trace an exception to workspace source files, or update issue status, use the zero-dependency Sentry Connector tools exposed by Vibex:

- `plugin__sentry-connector__list_issues`: Query issues across the configured Sentry organization or project (`query`, `organization`, `project`, `status`, `limit`). Start here to identify the target `issueId` and `shortId`.
- `plugin__sentry-connector__get_issue_events`: Fetch issue metadata plus recent events with formatted stacktrace frames, exception types/values, tags, breadcrumbs, culprit, and release. Always call this before proposing a code fix.
- `plugin__sentry-connector__resolve_issue`: Transition an issue to `"resolved"`, `"ignored"`, or `"unresolved"` after verifying the fix or triage decision.
- `plugin__sentry-connector__add_comment`: Post a concise root-cause note, PR/commit reference, or verification summary to the Sentry issue timeline.
- `plugin__sentry-connector__poll_new_issues`: Check for newly discovered unresolved issues since the last poll using KV + warm-worker deduplication.
- `plugin__sentry-connector__handle_webhook`: Normalize and store inbound Sentry webhook alerts (primarily invoked automatically by Vibex's webhook listener).

## Triage Best Practices

1. **Ground in real frames**: Run `get_issue_events` and map in-app stacktrace filenames, line numbers, and functions directly to files in the active Vibex workspace before editing code.
2. **Inspect breadcrumbs & release tags**: Check `release`, `environment`, HTTP/UI breadcrumbs, and runtime tags to understand reproduction conditions and avoid masking symptoms.
3. **Verify before resolving**: Write or run a targeted regression test reproducing the error path, then confirm with the user (or follow their instruction) before calling `resolve_issue` and posting a summary via `add_comment`.
4. **Never ask for raw tokens**: Auth tokens and webhook secrets stay exclusively in Vibex's OS Keychain and are injected by the Rust HTTP proxy. If a tool reports missing credentials, direct the user to **Config Center → Plugins → Sentry Connector → Settings**.

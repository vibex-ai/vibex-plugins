# Diagnose & Fix Sentry Issue

Investigate the active or specified Sentry issue and prepare a clean, verified code fix in the current Vibex workspace:

1. Call `plugin__sentry-connector__list_issues` (if no `issueId` was given) and `plugin__sentry-connector__get_issue_events` to retrieve the exception message, formatted in-app stacktrace frames, release tag, environment, and breadcrumbs.
2. Locate the matching source files and line numbers in the active workspace and explain the exact root cause.
3. Implement a minimal, defensive fix and add or update a regression test covering the failing edge case.
4. Run the relevant test suite and report verification results.
5. Offer to post a concise fix summary with `plugin__sentry-connector__add_comment` and mark the issue resolved with `plugin__sentry-connector__resolve_issue`.

---
title: Audit Text for Leaked Secrets & PII
description: Run PII & Secret Guard dry-run detection on pasted logs or config snippets before sharing externally.
---

Call `plugin__pii-secret-guard__get_guard_policy` to check the active Model Gateway Wasm protection mode, then run `plugin__pii-secret-guard__scan_text` against the text I provide below and summarize:

1. Which secret or PII categories were detected (without repeating raw secret values).
2. The safely redacted output ready for external tickets, PR comments, or docs.
3. Any recommended `.gitignore` or secret-rotation actions.

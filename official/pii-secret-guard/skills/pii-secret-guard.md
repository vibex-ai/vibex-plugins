# PII & Secret Guard Policy Skill

Use this skill when inspecting security policies or pre-scanning snippets before sharing logs, `.env` files, or customer data with external tools.

## Available Tools

- `plugin__pii-secret-guard__get_guard_policy`: Inspect the active Model Gateway Wasm filter mode (`redact` vs `block`), enabled detector categories, and custom keyword count.
- `plugin__pii-secret-guard__scan_text`: Dry-run the exact secret/PII detection rules against a text snippet and return redacted output plus matched categories.

## Guidelines

1. Never ask users to paste live production private keys or cloud credentials when a redacted placeholder suffices.
2. When debugging credential errors, call `scan_text` on log excerpts before pasting them into external tickets or documentation.

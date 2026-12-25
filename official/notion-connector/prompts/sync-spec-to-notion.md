# Sync Current Spec / Architecture Summary to Notion

Review the active Vibex workspace and recent implementation changes, then publish a crisp engineering summary to Notion:

1. Call `plugin__notion-connector__search_pages` to check whether a related doc or design spec already exists in Notion.
2. Prepare a structured Markdown document containing:
   - **Overview & Goals**
   - **Architecture & Key Decisions**
   - **Changed Modules / Contracts**
   - **Verification & Open Follow-ups** (as `- [ ]` checklist items)
3. Ask me whether to append to an existing page via `plugin__notion-connector__append_blocks` or create a fresh page via `plugin__notion-connector__create_page`, then execute and return the Notion page URL.

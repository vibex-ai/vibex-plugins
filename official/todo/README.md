# Workspace TODO for Vibex (v0.2)

Official native GPUI task workbench built on Vibex's sandboxed `nsh(js)` runtime and `@vibex/api` host bridge, deeply integrated with your active workspace and live 10-language UI.

![Workspace TODO Workbench](./assets/preview-workbench.png)

![Inline Task Inspector & 10-Language UI](./assets/preview-inspector.png)

## Key Capabilities

- **3-State Workflow & Progress Dashboard**: Track `To do`, `Doing`, and `Done` with a live completion progress bar, smart sorting (`Smart` / `Priority` / `Due` / `Newest`), pin-to-top, and one-click delete **Undo**.
- **Smart Quick-Add Syntax**: Type naturally like `Fix refresh token !high #auth @today crates/auth/src/session.rs:42` to set priority, tags, due date, and code reference in one stroke.
- **Inline Task Inspector**: Expand any card to manage **Subtasks** (with live `done/total` counter), **Notes**, **Tags**, **Due Dates** (`Today` / `Tomorrow` / `This week` with overdue highlight), and **Linked Workspace Files**.
- **Codebase `TODO`/`FIXME` Scanner & Jump-to-Editor**: Scan source files in the active workspace for `TODO:` / `FIXME:` comments and click any `file:line` chip to jump directly to that exact line in Vibex's code editor.
- **`TODO.md` & Markdown Sync**: Import tasks from `TODO.md` or paste Markdown checklists (`- [ ] ...`) directly, and view a live Markdown export snapshot of your filtered list.
- **Live 10-Language Localization**: Automatically syncs with Vibex's active language (`en`, `zh-CN`, `zh-TW`, `ja`, `ko`, `de`, `fr`, `es`, `pt-BR`, `ru`) via `vibex.app.locale` with zero reload.

# Workspace TODO for Vibex

Official native GPUI checklist plugin for Vibex built on the sandboxed `nsh(js)` runtime and `@vibex/api` host bridge.

基于 Vibex `nsh(js)` 沙箱与 `@vibex/api` 宿主桥接构建的官方原生工作区 TODO 面板插件。

## Features

- **Native GPUI Controls**: Uses `nsh` and `nsh/base` (`View`, `Text`, `Scroll`, `Input`, `Button`, `Checkbox`) with automatic theme inheritance (supports Light, Dark, and custom theme plugins).
- **Per-Workspace KV Persistence**: Stores each workspace's task list independently via `vibex.storage.kv.*` and automatically refreshes on `workspace.changed`.
- **Priority & Filtering**: Cycle task priorities (`HIGH` / `MED` / `LOW`), filter by `All` / `Open` / `Done`, and clear completed tasks in one click.
- **Status Bar Sync**: Keeps the remaining open task count visible via `vibex.ui.setStatusBadge`.

## Permissions

- `workspace.read` — reads the active workspace identifier and project name to scope TODO lists.
- `storage` — persists tasks inside the plugin's isolated key-value namespace.
- `notifications` — shows completion toasts and updates the status badge.

## Installation

### From Vibex Plugin Marketplace
1. Open **Config Center -> Plugins -> Marketplace**.
2. Search for **Workspace TODO** (`vibex-ai.todo`).
3. Click **Install**, review permissions, and open the **TODO** panel from the Right Rail.

### Local Hot-Reload Development
1. Clone this repository locally.
2. In Vibex, open **Config Center -> Plugins -> Installed -> Load local folder** and choose this directory.
3. Edit `ui/bundle.js` or `vibex-plugin.json` — Vibex watches the folder and hot-reloads UI updates live.

## License

MIT

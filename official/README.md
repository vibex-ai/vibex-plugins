# Official Monorepo Plugins

Official Vibex themes, native UI panels, connectors, IM channel bridges, MCP bundles, and Model Gateway Wasm filters live side by side under `official/<slug>/` without creating a separate GitHub repository per plugin.

## Official Plugin Catalog

| Slug | Version | Category | Key Primitives Showcased |
| --- | --- | --- | --- |
| `manus-assistant` | `0.1.1` | `bot_extension` | `contributes.cloudAssistants`, Manus Open API v2, Subtasks, Needs You Approvals |
| `muse-assistant` | `0.1.4` | `bot_extension` | `contributes.cloudAssistants`, Auto-Verified `mused` MCP + Live ACP Streaming, Interactive Choice Cards, Multi-Thread, Egress Approvals, Asleep Check |
| `dots-assistant` | `0.1.1` | `bot_extension` | `contributes.cloudAssistants`, Isolated stdio MCP, ChatGPT Dots Sync, Echo Dedup |
| `linear-connector` | `0.1.1` | `connector` | OAuth 2.0 PKCE + API Key, GraphQL, HMAC Webhook, `git.committed` Hooks, Warm Pool |
| `sentry-connector` | `0.1.2` | `connector` | Cloud + Self-Hosted `privateHosts`, Keychain Proxy, `schedules` Polling, HMAC Webhook |
| `jira-confluence-connector` | `0.1.2` | `connector` | Enterprise LAN `privateHosts` + Atlassian Cloud, Dual Auth, ADF/XHTML -> Markdown |
| `slack-channel` | `0.1.2` | `connector` | `contributes.imChannels` (`PluginImAdapter`), Block Kit Buttons, HMAC Webhook |
| `postgres-studio-connector` | `0.1.2` | `mcp_bundle` | `stdio` MCP Subprocess Pool, Keychain `DATABASE_URL`, Lexer Read-Only SQL Guard |
| `pii-secret-guard` | `0.1.2` | `development` | Pure-Rust `no_std` WebAssembly 1.0 `contributes.gatewayFilters` (Request + Response) |
| `notion-connector` | `0.2.1` | `connector` | Dual Auth, Warm QuickJS `bg/worker.js`, `@vibex-ai/*`, Floating Reader, 10 Languages |
| `todo` | `0.2.2` | `native_ui` | Native GPUI Task Workbench, Codebase TODO Scanner |
| `focus-pomodoro` | `0.1.2` | `native_ui` | Native GPUI Timer & Floating Scratchpad |
| `aurora-night-theme` | `0.1.1` | `theme` | Dual Light/Dark Theme, Wallpapers & Custom Icons |
| `christmas-theme` | `0.3.1` | `theme` | Seasonal Dual Theme Pack |

## Adding a New Official Plugin

1. Create `official/<slug>/` containing `vibex-plugin.json`, `README.md`, and plugin assets.
2. Add `registry/<slug>.json` pointing to this repository with `"path": "official/<slug>"`:

```json
{
  "schemaVersion": "vibex-plugin-registry-entry.v1",
  "id": "vibex-ai.<slug>",
  "slug": "<slug>",
  "repository": "https://github.com/vibex-ai/vibex-plugins",
  "path": "official/<slug>",
  "trustTier": "official",
  "notes": "Short summary of this official plugin."
}
```

3. Validate locally:

```bash
node scripts/plugin-check.mjs --all
node scripts/pack-plugin.mjs --dir official/<slug> --out-dir dist-release
```

4. Merge to `main`, then publish by pushing a scoped SemVer tag (or running the `Release Official Monorepo Plugin` workflow manually):

```bash
git tag <slug>-v0.1.0
git push origin <slug>-v0.1.0
```

GitHub Actions automatically packs `<slug>-<version>.vbxpkg` + `CHECKSUMS.sha256`, creates the GitHub Release, rebuilds and Ed25519-signs `catalog.v1.json` on `dist`, and purges the jsDelivr CDN cache.

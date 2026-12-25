# Curated Registry Entries

Each file in this directory (named `<slug>.json`) registers an official or verified plugin pointer conforming to [`schema.json`](schema.json).

## Single-Plugin Repository

```json
{
  "schemaVersion": "vibex-plugin-registry-entry.v1",
  "id": "vibex-ai.ink-mountain",
  "slug": "ink-mountain",
  "repository": "https://github.com/vibex-ai/vibex-plugin-ink-mountain",
  "trustTier": "official"
}
```

## Monorepo Subdirectory Plugin (`path`)

Multiple official or organization plugins can share a single GitHub repository by setting the optional `path` field to the plugin's relative subdirectory and publishing scoped releases tagged `<slug>-v<semver>` (for example, `ink-mountain-v0.1.0`):

```json
{
  "schemaVersion": "vibex-plugin-registry-entry.v1",
  "id": "vibex-ai.ink-mountain",
  "slug": "ink-mountain",
  "repository": "https://github.com/vibex-ai/vibex-plugins",
  "path": "official/ink-mountain",
  "trustTier": "official"
}
```

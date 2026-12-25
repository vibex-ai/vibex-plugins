# Official Monorepo Plugins

Official Vibex themes, native UI panels, and MCP/Skill bundles can live side by side in subdirectories under `official/<slug>/` without creating a separate GitHub repository per plugin.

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

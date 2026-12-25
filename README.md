# Vibex Plugins Registry (`vibex-ai/vibex-plugins`)

Official zero-server public plugin index, CI validator, and security advisory feed for **Vibex**.

## How Plugin Discovery Works

Vibex discovers plugins and themes through two tracks, indexed automatically every 30 minutes into the signed `dist` branch:

1. **Automatic GitHub Topic Discovery (Community)**
   - Create a public GitHub repository containing a valid `vibex-plugin.json` (`schemaVersion: "vibex-plugin.v1"`).
   - Add the GitHub repository topic `vibex-plugin`.
   - Publish a GitHub Release tagged `v<semver>` (or `<slug>@<semver>`) attaching:
     - `<slug>-<version>.vbxpkg` (ZIP or `.tar.gz` package archive)
     - `CHECKSUMS.sha256` (matching `<sha256>  <slug>-<version>.vbxpkg`)
2. **Fast-Track Curated Registry PR (Official / Verified — Single-Repo or Monorepo)**
   - Open a Pull Request adding `registry/<slug>.json` conforming to `registry/schema.json`.
   - For single-plugin repositories, omit `path` and tag releases `v<semver>`.
   - For monorepo plugins (including official plugins hosted under [`official/<slug>/`](official/README.md)), set `"path": "official/<slug>"` and tag releases `<slug>-v<semver>` (URL- and CDN-safe).
   - `verify-pr.yml` validates the pointer, repository URL, optional monorepo manifest, and metadata automatically.
   - Merging to `main` or pushing `<slug>-v<semver>` triggers catalog indexing, Ed25519 signing, and jsDelivr CDN cache purging.

## Static Catalog Endpoints (`dist` branch)

Vibex desktop and server clients fetch the signed static index without calling GitHub Search APIs:

- **CDN (jsDelivr)**:
  - `https://cdn.jsdelivr.net/gh/vibex-ai/vibex-plugins@dist/catalog.v1.json`
  - `https://cdn.jsdelivr.net/gh/vibex-ai/vibex-plugins@dist/catalog.v1.json.sig`
  - `https://cdn.jsdelivr.net/gh/vibex-ai/vibex-plugins@dist/advisories.v1.json`
  - `https://cdn.jsdelivr.net/gh/vibex-ai/vibex-plugins@dist/advisories.v1.json.sig`
- **GitHub Raw Fallback**:
  - `https://raw.githubusercontent.com/vibex-ai/vibex-plugins/dist/catalog.v1.json`
  - `https://raw.githubusercontent.com/vibex-ai/vibex-plugins/dist/catalog.v1.json.sig`
  - `https://raw.githubusercontent.com/vibex-ai/vibex-plugins/dist/advisories.v1.json`
  - `https://raw.githubusercontent.com/vibex-ai/vibex-plugins/dist/advisories.v1.json.sig`

## Verification & Security

- Every `catalog.v1.json` and `advisories.v1.json` published to `dist` is signed with Ed25519 (see [KEYS.md](KEYS.md)).
- Package archives are downloaded directly from publisher GitHub Releases and verified against recorded SHA-256 digests before extraction.
- Active security advisories in `advisories.v1.json` block affected releases across all installation paths and disable matching already-installed versions.

## Local Development & Testing

Requires Node.js 22+ (zero external npm dependencies):

```bash
node --test scripts/build-catalog.test.mjs
node scripts/plugin-check.mjs --all
node scripts/build-catalog.mjs --offline --out-dir dist-out
```

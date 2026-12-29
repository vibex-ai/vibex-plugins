#!/usr/bin/env node
/**
 * Deterministic zero-server catalog indexer and Ed25519 signer for
 * vibex-ai/vibex-plugins (Node.js 22+, zero external dependencies).
 *
 * Aggregates curated `registry/*.json` pointers and public GitHub repositories
 * tagged with topic `vibex-plugin`, validates each release's `vibex-plugin.json`
 * and `.vbxpkg` checksum, applies `advisories.v1.json`, and emits signed
 * `catalog.v1.json` + `advisories.v1.json` into `--out-dir`.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  PLUGIN_ADVISORIES_SCHEMA_VERSION,
  PLUGIN_CATALOG_SCHEMA_VERSION,
  PLUGIN_MAX_ARCHIVE_BYTES,
  PLUGIN_MAX_RELEASE_NOTES_CHARS,
  PLUGIN_MAX_THEME_ARCHIVE_BYTES,
  compareSemver,
  isValidSemver,
  signPayload,
  validateAdvisoriesFile,
  validateManifest,
  validateRegistryPointer,
  versionMatchesRange,
} from "./plugin-check.mjs";

const REGISTRY_REPO = "vibex-ai/vibex-plugins";
const GITHUB_TOPIC = "vibex-plugin";
const GITHUB_API = "https://api.github.com";

export function parseGitHubRepoUrl(url) {
  const m = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/.exec(
    url || "",
  );
  if (!m) return null;
  return { owner: m[1], repo: m[2] };
}

export function normalizeSubpath(subpath) {
  if (typeof subpath !== "string") return "";
  return subpath.trim().replace(/^\/+|\/+$/g, "");
}

export function joinRepoPath(subpath, relPath) {
  const cleanSub = normalizeSubpath(subpath);
  const cleanRel = String(relPath || "").replace(/^\/+/, "");
  return cleanSub ? `${cleanSub}/${cleanRel}` : cleanRel;
}

export function extractReleaseSemver(tagName, slug, requireSlugPrefix = false) {
  if (typeof tagName !== "string") return null;
  const candidates = [];
  if (slug) {
    if (tagName.startsWith(`${slug}-v`)) candidates.push(tagName.slice(slug.length + 2));
    if (tagName.startsWith(`${slug}@v`)) candidates.push(tagName.slice(slug.length + 2));
    if (tagName.startsWith(`${slug}@`)) candidates.push(tagName.slice(slug.length + 1));
  }
  if (!requireSlugPrefix) {
    if (tagName.startsWith("v")) candidates.push(tagName.slice(1));
    candidates.push(tagName);
  }
  for (const c of candidates) {
    if (isValidSemver(c)) return c;
  }
  return null;
}

export function parseChecksumsSha256(text) {
  const map = new Map();
  for (const line of String(text || "").split(/\r?\n/)) {
    const m = /^\s*([0-9a-fA-F]{64})\s+\*?(.+?)\s*$/.exec(line);
    if (m) {
      map.set(m[2].trim(), m[1].toLowerCase());
    }
  }
  return map;
}

/**
 * Computes date-sliced GitHub search queries when a topic query exceeds
 * GitHub Search API's 1,000-result cap.
 */
export function splitDateWindow(startIso, endIso) {
  const start = Date.parse(startIso);
  const end = Date.parse(endIso);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end - start <= 86400_000) {
    return null;
  }
  const mid = Math.floor((start + end) / 2);
  const fmt = (ms) => new Date(ms).toISOString().slice(0, 10);
  const midDate = fmt(mid);
  const nextDate = fmt(mid + 86400_000);
  if (midDate <= startIso || nextDate > endIso) return null;
  return [
    [startIso, midDate],
    [nextDate, endIso],
  ];
}

async function githubFetchJson(url, token) {
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "vibex-plugins-indexer/1.0",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error(`GitHub API ${res.status} for ${url}`);
  }
  return res.json();
}

async function fetchText(url, token, maxBytes = 1024 * 1024) {
  const headers = { "User-Agent": "vibex-plugins-indexer/1.0" };
  if (token && url.startsWith(GITHUB_API)) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > maxBytes) {
    throw new Error(`Response exceeded ${maxBytes} bytes for ${url}`);
  }
  return buf.toString("utf8");
}

async function discoverTopicRepos(token, nowIso) {
  const repos = new Map();
  const windows = [["2025-01-01", nowIso.slice(0, 10)]];
  while (windows.length > 0) {
    const [startDate, endDate] = windows.shift();
    const q = encodeURIComponent(
      `topic:${GITHUB_TOPIC} archived:false fork:false created:${startDate}..${endDate}`,
    );
    const first = await githubFetchJson(
      `${GITHUB_API}/search/repositories?q=${q}&sort=stars&order=desc&per_page=100&page=1`,
      token,
    );
    if ((first.total_count || 0) > 950) {
      const split = splitDateWindow(startDate, endDate);
      if (split) {
        windows.unshift(...split);
        continue;
      }
    }
    for (const item of first.items || []) {
      if (item && !item.private && item.html_url) {
        repos.set(`${item.html_url.toLowerCase()}#`, {
          owner: item.owner.login,
          repo: item.name,
          repositoryUrl: item.html_url,
          subpath: "",
          stars: Number(item.stargazers_count || 0),
          trustTier: "community",
          expectedId: null,
          expectedSlug: null,
        });
      }
    }
    const pages = Math.min(10, Math.ceil((first.total_count || 0) / 100));
    for (let page = 2; page <= pages; page += 1) {
      const next = await githubFetchJson(
        `${GITHUB_API}/search/repositories?q=${q}&sort=stars&order=desc&per_page=100&page=${page}`,
        token,
      );
      for (const item of next.items || []) {
        if (item && !item.private && item.html_url) {
          repos.set(`${item.html_url.toLowerCase()}#`, {
            owner: item.owner.login,
            repo: item.name,
            repositoryUrl: item.html_url,
            subpath: "",
            stars: Number(item.stargazers_count || 0),
            trustTier: "community",
            expectedId: null,
            expectedSlug: null,
          });
        }
      }
    }
  }
  return repos;
}

function parseSwatchHexRgb(raw) {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes("/")) return null;
  if (!trimmed.startsWith("#")) return null;
  const hex = trimmed.slice(1);
  let r;
  let g;
  let b;
  if (hex.length === 3) {
    r = Number.parseInt(hex[0], 16) * 17;
    g = Number.parseInt(hex[1], 16) * 17;
    b = Number.parseInt(hex[2], 16) * 17;
  } else if (hex.length === 6 || hex.length === 8) {
    r = Number.parseInt(hex.slice(0, 2), 16);
    g = Number.parseInt(hex.slice(2, 4), 16);
    b = Number.parseInt(hex.slice(4, 6), 16);
  } else {
    return null;
  }
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return null;
  const toHex = (n) => n.toString(16).padStart(2, "0");
  return { r, g, b, hex: `#${toHex(r)}${toHex(g)}${toHex(b)}` };
}

function swatchColorDistSq(a, b) {
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return dr * dr + dg * dg + db * db;
}

function extractVariantSwatch(semantic) {
  if (!semantic || typeof semantic !== "object") return [];
  const picked = [];
  const pushFirst = (keys, minDistSq) => {
    for (const key of keys) {
      const parsed = parseSwatchHexRgb(semantic[key]);
      if (!parsed) continue;
      if (picked.every((prev) => swatchColorDistSq(prev, parsed) >= minDistSq)) {
        picked.push(parsed);
        return;
      }
    }
  };

  pushFirst(["background", "sidebar"], 0);
  pushFirst(["secondary", "card", "sidebar", "muted", "accent"], 64);
  pushFirst(["primary", "sidebar-primary"], 64);

  for (const key of ["chart-1", "chart-2", "chart-3", "ring", "warning", "accent"]) {
    if (picked.length >= 5) break;
    const parsed = parseSwatchHexRgb(semantic[key]);
    if (!parsed) continue;
    if (picked.every((prev) => swatchColorDistSq(prev, parsed) >= 2500)) {
      picked.push(parsed);
    }
  }

  return picked.map((p) => p.hex);
}

export function extractThemeSwatch(themeDoc) {
  if (!themeDoc || !Array.isArray(themeDoc.themes)) return null;
  let dark = [];
  let light = [];
  for (const entry of themeDoc.themes) {
    if (!entry || typeof entry !== "object") continue;
    const colors = extractVariantSwatch(entry.semanticColors);
    if (colors.length < 2) continue;
    const mode = String(entry.mode || "").trim().toLowerCase();
    if (mode === "light") {
      if (light.length === 0) light = colors;
    } else if (dark.length === 0) {
      dark = colors;
    }
  }
  if (dark.length === 0 && light.length === 0) return null;
  return {
    ...(dark.length > 0 ? { dark } : {}),
    ...(light.length > 0 ? { light } : {}),
  };
}

export function buildCatalogEntryFromReleases({
  repoMeta,
  releases,
  advisories,
  manifestByTag,
  checksumsByTag,
  themeDocByTag = new Map(),
}) {
  const subpath = normalizeSubpath(repoMeta.subpath);
  const requireSlugPrefix = Boolean(subpath);
  const validVersions = [];
  let latestManifest = null;
  let latestTag = null;
  let totalDownloads = 0;

  for (const rel of releases) {
    if (!rel || rel.draft || rel.prerelease) continue;
    const manifest = manifestByTag.get(rel.tag_name);
    if (!manifest) continue;
    if (validateManifest(manifest).length > 0) continue;
    if (repoMeta.expectedId && manifest.id !== repoMeta.expectedId) continue;
    if (repoMeta.expectedSlug && manifest.slug !== repoMeta.expectedSlug) continue;

    const ver = extractReleaseSemver(rel.tag_name, manifest.slug, requireSlugPrefix);
    if (!ver || ver !== manifest.version) continue;

    const archiveName = `${manifest.slug}-${ver}.vbxpkg`;
    const asset = (rel.assets || []).find((a) => a && a.name === archiveName);
    if (!asset || !asset.browser_download_url) continue;

    const maxBytes =
      manifest.category === "theme"
        ? PLUGIN_MAX_THEME_ARCHIVE_BYTES
        : PLUGIN_MAX_ARCHIVE_BYTES;
    const sizeBytes = Number(asset.size || 0);
    if (sizeBytes <= 0 || sizeBytes > maxBytes) continue;

    const checksums = checksumsByTag.get(rel.tag_name) || new Map();
    const sha256 = checksums.get(archiveName);
    if (!sha256 || !/^[0-9a-f]{64}$/.test(sha256)) continue;

    const blockedByAdvisory = (advisories || []).some(
      (adv) =>
        adv.pluginId === manifest.id && versionMatchesRange(ver, adv.affectedVersionRange),
    );
    if (blockedByAdvisory) continue;

    totalDownloads += Number(asset.download_count || 0);
    const publishedAtMs = Date.parse(rel.published_at || rel.created_at || "") || 0;
    const releaseNotes = rel.body
      ? String(rel.body).slice(0, PLUGIN_MAX_RELEASE_NOTES_CHARS)
      : null;

    validVersions.push({
      version: ver,
      minVibexVersion: manifest.minVibexVersion,
      ...(manifest.nshRuntimeVersion ? { nshRuntimeVersion: manifest.nshRuntimeVersion } : {}),
      downloadUrl: asset.browser_download_url,
      sha256,
      sizeBytes,
      publishedAtMs,
      compatible: true,
      withdrawn: false,
      releaseNotes,
    });

    if (!latestManifest || compareSemver(ver, latestManifest.version) > 0) {
      latestManifest = manifest;
      latestTag = rel.tag_name;
    }
  }

  if (!latestManifest || validVersions.length === 0) {
    return null;
  }

  validVersions.sort((a, b) => compareSemver(b.version, a.version));
  const newest = validVersions[0];
  const contributes = latestManifest.contributes || {};
  const encodedTag = encodeURIComponent(latestTag);
  const rawBase = `https://raw.githubusercontent.com/${repoMeta.owner}/${repoMeta.repo}/${encodedTag}`;
  const cdnBase = `https://cdn.jsdelivr.net/gh/${repoMeta.owner}/${repoMeta.repo}@${encodedTag}`;
  const iconUrl = latestManifest.icon
    ? `${rawBase}/${joinRepoPath(subpath, latestManifest.icon)}`
    : `https://github.com/${repoMeta.owner}.png?size=96`;
  const iconLightUrl = latestManifest.iconLight
    ? `${rawBase}/${joinRepoPath(subpath, latestManifest.iconLight)}`
    : null;
  const iconDarkUrl = latestManifest.iconDark
    ? `${rawBase}/${joinRepoPath(subpath, latestManifest.iconDark)}`
    : null;
  const readmeUrl = `${rawBase}/${joinRepoPath(subpath, "README.md")}`;
  const readmeLocales = {};
  if (latestManifest.readmeLocales && typeof latestManifest.readmeLocales === "object") {
    for (const [tag, rel] of Object.entries(latestManifest.readmeLocales)) {
      if (typeof rel === "string" && rel.trim()) {
        readmeLocales[tag] = `${rawBase}/${joinRepoPath(subpath, rel.trim())}`;
      }
    }
  }
  const screenshots = Array.isArray(latestManifest.screenshots)
    ? latestManifest.screenshots
        .filter((shot) => shot && typeof shot.path === "string" && shot.path.trim())
        .map((shot) => ({
          url: `${cdnBase}/${joinRepoPath(subpath, shot.path.trim())}`,
          ...(shot.caption ? { caption: shot.caption } : {}),
          ...(shot.captionLocales && Object.keys(shot.captionLocales).length > 0
            ? { captionLocales: shot.captionLocales }
            : {}),
        }))
    : [];
  const repositoryUrl = subpath
    ? `${repoMeta.repositoryUrl}/tree/${encodedTag}/${subpath}`
    : repoMeta.repositoryUrl;
  const themeSwatch = extractThemeSwatch(themeDocByTag.get(latestTag));

  return {
    entry: {
      pluginId: latestManifest.id,
      slug: latestManifest.slug,
      name: latestManifest.name,
      ...(latestManifest.nameLocales && Object.keys(latestManifest.nameLocales).length > 0
        ? { nameLocales: latestManifest.nameLocales }
        : {}),
      publisher: latestManifest.publisher,
      trustTier: repoMeta.trustTier || "community",
      category: latestManifest.category,
      description: latestManifest.description || "",
      descriptionLocales: latestManifest.descriptionLocales || {},
      latestVersion: newest.version,
      compatibleVersion: newest.version,
      minVibexVersion: latestManifest.minVibexVersion,
      repositoryUrl,
      homepageUrl: latestManifest.homepage || null,
      license: latestManifest.license || null,
      stars: Number(repoMeta.stars || 0),
      downloads: totalDownloads,
      hasNativeUi: Array.isArray(contributes.views) && contributes.views.length > 0,
      hasThemes: Array.isArray(contributes.themes) && contributes.themes.length > 0,
      hasMcpServers:
        (Array.isArray(contributes.mcpServers) && contributes.mcpServers.length > 0) ||
        (Array.isArray(contributes.agentTools) && contributes.agentTools.length > 0),
      ...(themeSwatch ? { themeSwatch } : {}),
      updatedAtMs: newest.publishedAtMs,
    },
    manifest: latestManifest,
    iconUrl,
    ...(iconLightUrl ? { iconLightUrl } : {}),
    ...(iconDarkUrl ? { iconDarkUrl } : {}),
    readmeUrl,
    ...(Object.keys(readmeLocales).length > 0 ? { readmeLocales } : {}),
    ...(screenshots.length > 0 ? { screenshots } : {}),
    versions: validVersions,
  };
}

function loadRegistryPointers(repoRoot) {
  const dir = path.join(repoRoot, "registry");
  if (!fs.existsSync(dir)) return [];
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json") && f !== "schema.json")
    .sort();
  const pointers = [];
  for (const file of files) {
    const slug = file.slice(0, -".json".length);
    const data = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
    const errs = validateRegistryPointer(data, slug);
    if (errs.length > 0) {
      throw new Error(`Invalid registry/${file}: ${errs.join("; ")}`);
    }
    pointers.push(data);
  }
  return pointers;
}

function loadAdvisories(repoRoot, nowIso, nowMs) {
  const filePath = path.join(repoRoot, "advisories.v1.json");
  const doc = JSON.parse(fs.readFileSync(filePath, "utf8"));
  const errs = validateAdvisoriesFile(doc);
  if (errs.length > 0) {
    throw new Error(`Invalid advisories.v1.json: ${errs.join("; ")}`);
  }
  return {
    schemaVersion: PLUGIN_ADVISORIES_SCHEMA_VERSION,
    generatedAt: nowIso,
    generatedAtMs: nowMs,
    advisories: (doc.advisories || []).map((adv) => ({
      advisoryId: adv.advisoryId,
      pluginId: adv.pluginId,
      affectedVersionRange: adv.affectedVersionRange,
      severity: adv.severity,
      reason: adv.reason,
      referenceUrl: adv.referenceUrl || null,
      fetchedAtMs: nowMs,
    })),
  };
}

async function fetchRepositorySnapshot(owner, repo, token, cache) {
  const key = `${owner}/${repo}`.toLowerCase();
  if (cache.has(key)) return cache.get(key);

  const repoInfo = await githubFetchJson(`${GITHUB_API}/repos/${owner}/${repo}`, token);
  if (repoInfo.private || repoInfo.archived) {
    cache.set(key, null);
    return null;
  }
  const stars = Number(repoInfo.stargazers_count || 0);
  const releases = [];
  for (let page = 1; page <= 3; page += 1) {
    const batch = await githubFetchJson(
      `${GITHUB_API}/repos/${owner}/${repo}/releases?per_page=100&page=${page}`,
      token,
    );
    if (!Array.isArray(batch) || batch.length === 0) break;
    releases.push(...batch);
    if (batch.length < 100) break;
  }
  const snapshot = { stars, releases };
  cache.set(key, snapshot);
  return snapshot;
}

async function indexSingleRepository(repoMeta, advisories, token, repoCache = new Map()) {
  const { owner, repo } = repoMeta;
  const subpath = normalizeSubpath(repoMeta.subpath);
  const requireSlugPrefix = Boolean(subpath);
  const snapshot = await fetchRepositorySnapshot(owner, repo, token, repoCache);
  if (!snapshot) return null;

  const stars = repoMeta.stars ?? snapshot.stars;
  const releases = snapshot.releases;
  const manifestByTag = new Map();
  const checksumsByTag = new Map();
  const manifestRelPath = joinRepoPath(subpath, "vibex-plugin.json");

  for (const rel of releases) {
    if (!rel || rel.draft || rel.prerelease) continue;
    if (requireSlugPrefix && repoMeta.expectedSlug) {
      if (!extractReleaseSemver(rel.tag_name, repoMeta.expectedSlug, true)) {
        continue;
      }
    }
    const rawManifestUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(rel.tag_name)}/${manifestRelPath}`;
    try {
      const rawManifest = await fetchText(rawManifestUrl, token, 256 * 1024);
      manifestByTag.set(rel.tag_name, JSON.parse(rawManifest));
    } catch {
      continue;
    }
    const checksumAsset = (rel.assets || []).find((a) => a && a.name === "CHECKSUMS.sha256");
    if (checksumAsset?.browser_download_url) {
      try {
        const text = await fetchText(checksumAsset.browser_download_url, token, 128 * 1024);
        checksumsByTag.set(rel.tag_name, parseChecksumsSha256(text));
      } catch {
        // release without readable checksums is skipped by buildCatalogEntryFromReleases
      }
    }
  }

  const indexed = buildCatalogEntryFromReleases({
    repoMeta: { ...repoMeta, subpath, stars },
    releases,
    advisories,
    manifestByTag,
    checksumsByTag,
  });
  if (indexed && indexed.entry.hasThemes && !indexed.entry.themeSwatch) {
    const firstThemePath = indexed.manifest?.contributes?.themes?.[0]?.path;
    const latestTag = releases.find(
      (r) =>
        r &&
        !r.draft &&
        !r.prerelease &&
        manifestByTag.get(r.tag_name)?.version === indexed.entry.latestVersion,
    )?.tag_name;
    if (typeof firstThemePath === "string" && firstThemePath.trim() && latestTag) {
      const themeRel = joinRepoPath(subpath, firstThemePath.trim());
      const rawThemeUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(latestTag)}/${themeRel}`;
      try {
        const rawTheme = await fetchText(rawThemeUrl, token, 512 * 1024);
        const swatch = extractThemeSwatch(JSON.parse(rawTheme));
        if (swatch) {
          indexed.entry.themeSwatch = swatch;
        }
      } catch {
        // Best-effort swatch enrichment; omit when theme JSON is unreadable.
      }
    }
  }
  return indexed;
}

const TRUST_TIER_RANK = { official: 3, verified: 2, community: 1 };

/**
 * Wraps raw signed JSON bytes and their Base64 Ed25519 signature into a single
 * atomic CDN-cacheable envelope (`*.signed.json`) so payload and signature can
 * never skew across multi-tier CDN caches.
 */
export function buildSignedFeedEnvelope(rawJson, signatureB64) {
  return (
    JSON.stringify(
      {
        schemaVersion: 1,
        algorithm: "ed25519",
        signature: String(signatureB64).trim(),
        payload: String(rawJson),
      },
      null,
      2,
    ) + "\n"
  );
}

export async function buildDistArtifacts({
  repoRoot,
  outDir,
  offline = false,
  githubToken = process.env.GITHUB_TOKEN || "",
  signingKey = process.env.VIBEX_CATALOG_SIGNING_KEY || "",
  now = new Date(),
}) {
  const nowIso = now.toISOString();
  const nowMs = now.getTime();
  const pointers = loadRegistryPointers(repoRoot);
  const advisoriesDoc = loadAdvisories(repoRoot, nowIso, nowMs);

  const candidates = new Map();
  if (!offline) {
    const discovered = await discoverTopicRepos(githubToken, nowIso);
    for (const [key, value] of discovered.entries()) {
      candidates.set(key, value);
    }
  }
  for (const ptr of pointers) {
    const parsed = parseGitHubRepoUrl(ptr.repository);
    if (!parsed) continue;
    const subpath = normalizeSubpath(ptr.path);
    const key = `${ptr.repository.toLowerCase()}#${subpath}`;
    const existing = candidates.get(key);
    candidates.set(key, {
      owner: parsed.owner,
      repo: parsed.repo,
      repositoryUrl: ptr.repository,
      subpath,
      stars: existing?.stars ?? null,
      trustTier: ptr.trustTier,
      expectedId: ptr.id,
      expectedSlug: ptr.slug,
    });
  }

  const entriesById = new Map();
  if (!offline) {
    const repoCache = new Map();
    for (const repoMeta of candidates.values()) {
      try {
        const indexed = await indexSingleRepository(
          repoMeta,
          advisoriesDoc.advisories,
          githubToken,
          repoCache,
        );
        if (indexed) {
          const prev = entriesById.get(indexed.entry.pluginId);
          if (
            !prev ||
            (TRUST_TIER_RANK[indexed.entry.trustTier] || 0) >
              (TRUST_TIER_RANK[prev.entry.trustTier] || 0)
          ) {
            entriesById.set(indexed.entry.pluginId, indexed);
          }
        }
      } catch (err) {
        const suffix = repoMeta.subpath ? ` (${repoMeta.subpath})` : "";
        console.warn(`WARN: skipped ${repoMeta.repositoryUrl}${suffix}: ${err.message}`);
      }
    }
  }

  const entries = Array.from(entriesById.values());

  entries.sort((a, b) => {
    if (b.entry.stars !== a.entry.stars) return b.entry.stars - a.entry.stars;
    if (b.entry.downloads !== a.entry.downloads) return b.entry.downloads - a.entry.downloads;
    return a.entry.pluginId.localeCompare(b.entry.pluginId);
  });

  const catalogDoc = {
    schemaVersion: PLUGIN_CATALOG_SCHEMA_VERSION,
    generatedAt: nowIso,
    generatedAtMs: nowMs,
    registryRepo: REGISTRY_REPO,
    entries,
  };

  fs.mkdirSync(outDir, { recursive: true });
  const catalogJson = JSON.stringify(catalogDoc, null, 2) + "\n";
  const advisoriesJson = JSON.stringify(advisoriesDoc, null, 2) + "\n";

  fs.writeFileSync(path.join(outDir, "catalog.v1.json"), catalogJson, "utf8");
  fs.writeFileSync(path.join(outDir, "advisories.v1.json"), advisoriesJson, "utf8");

  let signed = false;
  if (signingKey && signingKey.trim()) {
    const catalogSig = signPayload(Buffer.from(catalogJson, "utf8"), signingKey);
    const advisoriesSig = signPayload(Buffer.from(advisoriesJson, "utf8"), signingKey);
    fs.writeFileSync(path.join(outDir, "catalog.v1.json.sig"), catalogSig + "\n", "utf8");
    fs.writeFileSync(path.join(outDir, "advisories.v1.json.sig"), advisoriesSig + "\n", "utf8");
    fs.writeFileSync(
      path.join(outDir, "catalog.v1.signed.json"),
      buildSignedFeedEnvelope(catalogJson, catalogSig),
      "utf8",
    );
    fs.writeFileSync(
      path.join(outDir, "advisories.v1.signed.json"),
      buildSignedFeedEnvelope(advisoriesJson, advisoriesSig),
      "utf8",
    );
    signed = true;
  }

  return { catalogDoc, advisoriesDoc, signed };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const offline = args.includes("--offline");
  const outIdx = args.indexOf("--out-dir");
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const outDir = path.resolve(repoRoot, outIdx >= 0 && args[outIdx + 1] ? args[outIdx + 1] : "dist-out");

  const result = await buildDistArtifacts({ repoRoot, outDir, offline });
  console.log(
    `Built catalog (${result.catalogDoc.entries.length} plugins, ${result.advisoriesDoc.advisories.length} advisories, signed=${result.signed}) -> ${outDir}`,
  );
}

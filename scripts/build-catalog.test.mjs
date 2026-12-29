import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  buildCatalogEntryFromReleases,
  buildDistArtifacts,
  extractReleaseSemver,
  extractThemeSwatch,
  joinRepoPath,
  parseChecksumsSha256,
  splitDateWindow,
} from "./build-catalog.mjs";
import { packPluginDirectory } from "./pack-plugin.mjs";
import {
  PLUGIN_MANIFEST_SCHEMA_VERSION,
  signPayload,
  validateAdvisoriesFile,
  validateManifest,
  validatePluginId,
  validateRegistryPointer,
  verifyPayloadSignature,
  versionMatchesRange,
} from "./plugin-check.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function sampleManifest(version = "1.0.0") {
  return {
    schemaVersion: PLUGIN_MANIFEST_SCHEMA_VERSION,
    id: "acme.ink-mountain",
    slug: "ink-mountain",
    name: "Ink Mountain",
    version,
    minVibexVersion: "0.2.0",
    publisher: "acme",
    license: "MIT",
    description: "Warm paper light and ink dark theme pack.",
    category: "theme",
    icon: "assets/icon.svg",
    homepage: "https://example.org/ink-mountain",
    repository: "https://github.com/acme/vibex-plugin-ink-mountain",
    contributes: {
      themes: [{ path: "themes/ink-mountain.json" }],
    },
  };
}

test("plugin id and manifest validation enforce strict safety rules", () => {
  assert.equal(validatePluginId("acme.ink-mountain").ok, true);
  assert.equal(validatePluginId("acme.bad--slug").ok, false);
  assert.equal(validatePluginId("no-dot").ok, false);

  assert.deepEqual(validateManifest(sampleManifest()), []);

  const bad = sampleManifest();
  bad.icon = "../escape.svg";
  bad.homepage = "https://user:pass@example.org";
  bad.version = "not-semver";
  const codes = new Set(validateManifest(bad).map((e) => e.code));
  assert.ok(codes.has("plugin_manifest_icon_path_invalid"));
  assert.ok(codes.has("plugin_url_rejected"));
  assert.ok(codes.has("plugin_manifest_version_invalid"));
});

test("registry pointer and advisory file validation", () => {
  assert.deepEqual(
    validateRegistryPointer(
      {
        schemaVersion: "vibex-plugin-registry-entry.v1",
        id: "acme.ink-mountain",
        slug: "ink-mountain",
        repository: "https://github.com/acme/vibex-plugin-ink-mountain",
        trustTier: "verified",
      },
      "ink-mountain",
    ),
    [],
  );
  assert.ok(
    validateRegistryPointer(
      {
        schemaVersion: "vibex-plugin-registry-entry.v1",
        id: "acme.other",
        slug: "ink-mountain",
        repository: "http://evil.invalid/repo",
        trustTier: "root",
      },
      "wrong-file",
    ).length >= 3,
  );

  const advisories = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, "advisories.v1.json"), "utf8"),
  );
  assert.deepEqual(validateAdvisoriesFile(advisories), []);
});

test("release indexing filters advisory-blocked releases and parses checksums", () => {
  const shaOk = "a".repeat(64);
  const shaBad = "b".repeat(64);
  const checksumsV1 = parseChecksumsSha256(`${shaBad}  ink-mountain-1.0.0.vbxpkg\n`);
  const checksumsV2 = parseChecksumsSha256(`${shaOk}  ink-mountain-1.1.0.vbxpkg\n`);

  const entry = buildCatalogEntryFromReleases({
    repoMeta: {
      owner: "acme",
      repo: "vibex-plugin-ink-mountain",
      repositoryUrl: "https://github.com/acme/vibex-plugin-ink-mountain",
      stars: 88,
      trustTier: "verified",
      expectedId: "acme.ink-mountain",
    },
    releases: [
      {
        tag_name: "v1.0.0",
        draft: false,
        prerelease: false,
        published_at: "2026-12-01T00:00:00Z",
        body: "Initial release",
        assets: [
          {
            name: "ink-mountain-1.0.0.vbxpkg",
            size: 4096,
            download_count: 10,
            browser_download_url:
              "https://github.com/acme/vibex-plugin-ink-mountain/releases/download/v1.0.0/ink-mountain-1.0.0.vbxpkg",
          },
        ],
      },
      {
        tag_name: "v1.1.0",
        draft: false,
        prerelease: false,
        published_at: "2026-12-10T00:00:00Z",
        body: "Security fix",
        assets: [
          {
            name: "ink-mountain-1.1.0.vbxpkg",
            size: 5120,
            download_count: 25,
            browser_download_url:
              "https://github.com/acme/vibex-plugin-ink-mountain/releases/download/v1.1.0/ink-mountain-1.1.0.vbxpkg",
          },
        ],
      },
    ],
    advisories: [
      {
        advisoryId: "VBX-ADV-2026-0001",
        pluginId: "acme.ink-mountain",
        affectedVersionRange: "<1.1.0",
        severity: "high",
        reason: "Affected test version",
      },
    ],
    manifestByTag: new Map([
      ["v1.0.0", sampleManifest("1.0.0")],
      ["v1.1.0", sampleManifest("1.1.0")],
    ]),
    checksumsByTag: new Map([
      ["v1.0.0", checksumsV1],
      ["v1.1.0", checksumsV2],
    ]),
  });

  assert.ok(entry);
  assert.equal(entry.entry.latestVersion, "1.1.0");
  assert.equal(entry.versions.length, 1);
  assert.equal(entry.versions[0].sha256, shaOk);
  assert.equal(entry.entry.stars, 88);
  assert.equal(entry.entry.downloads, 25);
  assert.equal(entry.entry.hasThemes, true);
  assert.equal(versionMatchesRange("1.0.0", "<1.1.0"), true);
  assert.equal(versionMatchesRange("1.1.0", "<1.1.0"), false);
});

test("date window splitter divides wide ranges deterministically", () => {
  const split = splitDateWindow("2025-01-01", "2026-12-24");
  assert.ok(split);
  assert.equal(split.length, 2);
  assert.equal(split[0][0], "2025-01-01");
  assert.equal(split[1][1], "2026-12-24");
});

test("offline build signs catalog and advisories with Ed25519 and detects tampering", async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  const privPem = privateKey.export({ type: "pkcs8", format: "pem" });
  const pubDer = publicKey.export({ type: "spki", format: "der" });
  const pubRawB64 = pubDer.subarray(pubDer.length - 32).toString("base64");

  const tmpBase = path.join(os.homedir(), "tmp");
  fs.mkdirSync(tmpBase, { recursive: true });
  const outDir = fs.mkdtempSync(path.join(tmpBase, "vibex-plugins-test-"));
  try {
    const result = await buildDistArtifacts({
      repoRoot: REPO_ROOT,
      outDir,
      offline: true,
      signingKey: privPem,
    });
    assert.equal(result.signed, true);
    const catalogBytes = fs.readFileSync(path.join(outDir, "catalog.v1.json"));
    const catalogSig = fs.readFileSync(path.join(outDir, "catalog.v1.json.sig"), "utf8");
    assert.equal(verifyPayloadSignature(catalogBytes, catalogSig, pubRawB64), true);

    const catalogEnvelope = JSON.parse(
      fs.readFileSync(path.join(outDir, "catalog.v1.signed.json"), "utf8"),
    );
    assert.equal(catalogEnvelope.schemaVersion, 1);
    assert.equal(catalogEnvelope.algorithm, "ed25519");
    assert.equal(catalogEnvelope.signature, catalogSig.trim());
    assert.equal(catalogEnvelope.payload, catalogBytes.toString("utf8"));
    assert.equal(
      verifyPayloadSignature(
        Buffer.from(catalogEnvelope.payload, "utf8"),
        catalogEnvelope.signature,
        pubRawB64,
      ),
      true,
    );

    const advisoriesBytes = fs.readFileSync(path.join(outDir, "advisories.v1.json"));
    const advisoriesSig = fs.readFileSync(path.join(outDir, "advisories.v1.json.sig"), "utf8");
    const advisoriesEnvelope = JSON.parse(
      fs.readFileSync(path.join(outDir, "advisories.v1.signed.json"), "utf8"),
    );
    assert.equal(advisoriesEnvelope.schemaVersion, 1);
    assert.equal(advisoriesEnvelope.algorithm, "ed25519");
    assert.equal(advisoriesEnvelope.signature, advisoriesSig.trim());
    assert.equal(advisoriesEnvelope.payload, advisoriesBytes.toString("utf8"));
    assert.equal(
      verifyPayloadSignature(
        Buffer.from(advisoriesEnvelope.payload, "utf8"),
        advisoriesEnvelope.signature,
        pubRawB64,
      ),
      true,
    );

    const tampered = Buffer.from(catalogBytes);
    tampered[0] ^= 0x01;
    assert.equal(verifyPayloadSignature(tampered, catalogSig, pubRawB64), false);

    // Also confirm direct signPayload helper matches
    const directSig = signPayload(catalogBytes, privPem);
    assert.equal(directSig, catalogSig.trim());
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});

test("registry pointer accepts safe monorepo path and rejects traversal", () => {
  assert.deepEqual(
    validateRegistryPointer(
      {
        schemaVersion: "vibex-plugin-registry-entry.v1",
        id: "vibex-ai.nord-frost",
        slug: "nord-frost",
        repository: "https://github.com/vibex-ai/vibex-plugins",
        path: "official/nord-frost",
        trustTier: "official",
      },
      "nord-frost",
    ),
    [],
  );

  for (const badPath of ["", "/official/nord-frost", "official/nord-frost/", "../escape", "a\\b"]) {
    const errs = validateRegistryPointer(
      {
        schemaVersion: "vibex-plugin-registry-entry.v1",
        id: "vibex-ai.nord-frost",
        slug: "nord-frost",
        repository: "https://github.com/vibex-ai/vibex-plugins",
        path: badPath,
        trustTier: "official",
      },
      "nord-frost",
    );
    assert.ok(errs.length > 0, `expected invalid path to fail: ${JSON.stringify(badPath)}`);
  }
});

test("extractReleaseSemver enforces slug prefix for monorepo plugins", () => {
  assert.equal(extractReleaseSemver("v1.2.3", "alpha", false), "1.2.3");
  assert.equal(extractReleaseSemver("alpha-v1.2.3", "alpha", false), "1.2.3");
  assert.equal(extractReleaseSemver("alpha@1.2.3", "alpha", false), "1.2.3");

  assert.equal(extractReleaseSemver("alpha-v1.2.3", "alpha", true), "1.2.3");
  assert.equal(extractReleaseSemver("alpha@v1.2.3", "alpha", true), "1.2.3");
  assert.equal(extractReleaseSemver("alpha@1.2.3", "alpha", true), "1.2.3");
  assert.equal(extractReleaseSemver("v1.2.3", "alpha", true), null);
  assert.equal(extractReleaseSemver("beta-v1.2.3", "alpha", true), null);
  assert.equal(joinRepoPath("official/alpha", "assets/icon.svg"), "official/alpha/assets/icon.svg");
  assert.equal(joinRepoPath("", "assets/icon.svg"), "assets/icon.svg");
});

test("monorepo indexing isolates releases and builds subdirectory raw URLs per plugin", () => {
  const shaAlpha = "1".repeat(64);
  const shaBeta = "2".repeat(64);
  const manifestAlpha = {
    ...sampleManifest("0.3.0"),
    id: "vibex-ai.alpha-theme",
    slug: "alpha-theme",
    name: "Alpha Theme",
    publisher: "vibex-ai",
    repository: "https://github.com/vibex-ai/vibex-plugins",
  };
  const manifestBeta = {
    ...sampleManifest("1.0.0"),
    id: "vibex-ai.beta-panel",
    slug: "beta-panel",
    name: "Beta Panel",
    publisher: "vibex-ai",
    category: "native_ui",
    repository: "https://github.com/vibex-ai/vibex-plugins",
    contributes: {
      views: [{ id: "beta-main", title: "Beta", slot: "right_rail", entry: "ui/bundle.js" }],
    },
  };

  const sharedReleases = [
    {
      tag_name: "v9.9.9",
      draft: false,
      prerelease: false,
      published_at: "2026-12-20T00:00:00Z",
      assets: [],
    },
    {
      tag_name: "alpha-theme-v0.3.0",
      draft: false,
      prerelease: false,
      published_at: "2026-12-24T00:00:00Z",
      body: "Alpha release",
      assets: [
        {
          name: "alpha-theme-0.3.0.vbxpkg",
          size: 4096,
          download_count: 19,
          browser_download_url:
            "https://github.com/vibex-ai/vibex-plugins/releases/download/alpha-theme-v0.3.0/alpha-theme-0.3.0.vbxpkg",
        },
      ],
    },
    {
      tag_name: "beta-panel-v1.0.0",
      draft: false,
      prerelease: false,
      published_at: "2026-12-25T00:00:00Z",
      body: "Beta release",
      assets: [
        {
          name: "beta-panel-1.0.0.vbxpkg",
          size: 8192,
          download_count: 42,
          browser_download_url:
            "https://github.com/vibex-ai/vibex-plugins/releases/download/beta-panel-v1.0.0/beta-panel-1.0.0.vbxpkg",
        },
      ],
    },
  ];

  const alphaEntry = buildCatalogEntryFromReleases({
    repoMeta: {
      owner: "vibex-ai",
      repo: "vibex-plugins",
      repositoryUrl: "https://github.com/vibex-ai/vibex-plugins",
      subpath: "official/alpha-theme",
      stars: 120,
      trustTier: "official",
      expectedId: "vibex-ai.alpha-theme",
      expectedSlug: "alpha-theme",
    },
    releases: sharedReleases,
    advisories: [],
    manifestByTag: new Map([["alpha-theme-v0.3.0", manifestAlpha]]),
    checksumsByTag: new Map([
      ["alpha-theme-v0.3.0", parseChecksumsSha256(`${shaAlpha}  alpha-theme-0.3.0.vbxpkg\n`)],
    ]),
  });

  const betaEntry = buildCatalogEntryFromReleases({
    repoMeta: {
      owner: "vibex-ai",
      repo: "vibex-plugins",
      repositoryUrl: "https://github.com/vibex-ai/vibex-plugins",
      subpath: "official/beta-panel",
      stars: 120,
      trustTier: "official",
      expectedId: "vibex-ai.beta-panel",
      expectedSlug: "beta-panel",
    },
    releases: sharedReleases,
    advisories: [],
    manifestByTag: new Map([["beta-panel-v1.0.0", manifestBeta]]),
    checksumsByTag: new Map([
      ["beta-panel-v1.0.0", parseChecksumsSha256(`${shaBeta}  beta-panel-1.0.0.vbxpkg\n`)],
    ]),
  });

  assert.ok(alphaEntry && betaEntry);
  assert.equal(alphaEntry.entry.latestVersion, "0.3.0");
  assert.equal(alphaEntry.entry.downloads, 19);
  assert.equal(
    alphaEntry.iconUrl,
    "https://raw.githubusercontent.com/vibex-ai/vibex-plugins/alpha-theme-v0.3.0/official/alpha-theme/assets/icon.svg",
  );
  assert.equal(
    alphaEntry.readmeUrl,
    "https://raw.githubusercontent.com/vibex-ai/vibex-plugins/alpha-theme-v0.3.0/official/alpha-theme/README.md",
  );
  assert.equal(
    alphaEntry.entry.repositoryUrl,
    "https://github.com/vibex-ai/vibex-plugins/tree/alpha-theme-v0.3.0/official/alpha-theme",
  );

  assert.equal(betaEntry.entry.latestVersion, "1.0.0");
  assert.equal(betaEntry.entry.downloads, 42);
  assert.equal(
    betaEntry.readmeUrl,
    "https://raw.githubusercontent.com/vibex-ai/vibex-plugins/beta-panel-v1.0.0/official/beta-panel/README.md",
  );
});

test("packPluginDirectory creates deterministic valid .vbxpkg archives and checksums", () => {
  const tmpBase = path.join(os.homedir(), "tmp");
  fs.mkdirSync(tmpBase, { recursive: true });
  const workDir = fs.mkdtempSync(path.join(tmpBase, "vibex-pack-test-"));
  try {
    const pluginDir = path.join(workDir, "plugin");
    fs.mkdirSync(path.join(pluginDir, "assets"), { recursive: true });
    fs.mkdirSync(path.join(pluginDir, "themes"), { recursive: true });
    fs.writeFileSync(
      path.join(pluginDir, "vibex-plugin.json"),
      JSON.stringify(sampleManifest("1.2.3"), null, 2),
      "utf8",
    );
    fs.writeFileSync(path.join(pluginDir, "assets", "icon.svg"), "<svg/>", "utf8");
    fs.writeFileSync(path.join(pluginDir, "themes", "ink-mountain.json"), "{}", "utf8");
    fs.writeFileSync(path.join(pluginDir, ".gitignore"), "*.log\n", "utf8");

    const out1 = path.join(workDir, "out1");
    const out2 = path.join(workDir, "out2");
    const r1 = packPluginDirectory({ pluginDir, outDir: out1 });
    const r2 = packPluginDirectory({ pluginDir, outDir: out2 });

    assert.equal(r1.archiveName, "ink-mountain-1.2.3.vbxpkg");
    assert.equal(r1.fileCount, 3);
    assert.equal(r1.sha256, r2.sha256);
    assert.deepEqual(fs.readFileSync(r1.archivePath), fs.readFileSync(r2.archivePath));
    const checksumLine = fs.readFileSync(r1.checksumPath, "utf8").trim();
    assert.equal(checksumLine, `${r1.sha256}  ink-mountain-1.2.3.vbxpkg`);
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
});

test("manifest validation and catalog output support localized names, READMEs, and screenshots", () => {
  const manifest = {
    ...sampleManifest("0.3.0"),
    id: "vibex-ai.christmas-theme",
    slug: "christmas-theme",
    name: "Christmas Theme",
    nameLocales: { "zh-CN": "圣诞主题", ja: "クリスマス テーマ" },
    publisher: "vibex-ai",
    readmeLocales: { "zh-CN": "README.zh-CN.md", ja: "README.ja.md" },
    screenshots: [
      {
        path: "assets/preview-dark.png",
        caption: "Dark theme preview",
        captionLocales: { "zh-CN": "深色主题预览" },
      },
    ],
  };
  assert.deepEqual(validateManifest(manifest), []);

  const badShot = { ...manifest, screenshots: [{ path: "../evil.png" }] };
  assert.ok(validateManifest(badShot).some((e) => e.code === "plugin_manifest_screenshot_path_invalid"));

  const sha = "c".repeat(64);
  const entry = buildCatalogEntryFromReleases({
    repoMeta: {
      owner: "vibex-ai",
      repo: "vibex-plugins",
      repositoryUrl: "https://github.com/vibex-ai/vibex-plugins",
      subpath: "official/christmas-theme",
      stars: 10,
      trustTier: "official",
      expectedId: "vibex-ai.christmas-theme",
      expectedSlug: "christmas-theme",
    },
    releases: [
      {
        tag_name: "christmas-theme-v0.3.0",
        draft: false,
        prerelease: false,
        published_at: "2026-12-25T00:00:00Z",
        assets: [
          {
            name: "christmas-theme-0.3.0.vbxpkg",
            size: 16384,
            download_count: 5,
            browser_download_url:
              "https://github.com/vibex-ai/vibex-plugins/releases/download/christmas-theme-v0.3.0/christmas-theme-0.3.0.vbxpkg",
          },
        ],
      },
    ],
    advisories: [],
    manifestByTag: new Map([["christmas-theme-v0.3.0", manifest]]),
    checksumsByTag: new Map([
      ["christmas-theme-v0.3.0", parseChecksumsSha256(`${sha}  christmas-theme-0.3.0.vbxpkg\n`)],
    ]),
  });

  assert.ok(entry);
  assert.equal(entry.entry.nameLocales["zh-CN"], "圣诞主题");
  assert.equal(
    entry.readmeLocales["zh-CN"],
    "https://raw.githubusercontent.com/vibex-ai/vibex-plugins/christmas-theme-v0.3.0/official/christmas-theme/README.zh-CN.md",
  );
  assert.equal(entry.screenshots.length, 1);
  assert.equal(
    entry.screenshots[0].url,
    "https://cdn.jsdelivr.net/gh/vibex-ai/vibex-plugins@christmas-theme-v0.3.0/official/christmas-theme/assets/preview-dark.png",
  );
  assert.equal(entry.screenshots[0].captionLocales["zh-CN"], "深色主题预览");
});

test("extractThemeSwatch extracts distinct dark and light palettes for catalog theme cards", () => {
  const christmasDoc = JSON.parse(
    fs.readFileSync(
      path.join(REPO_ROOT, "official/christmas-theme/themes/christmas.json"),
      "utf8",
    ),
  );
  const christmasSwatch = extractThemeSwatch(christmasDoc);
  assert.deepEqual(christmasSwatch, {
    dark: ["#0c1410", "#1c2d25", "#c7343a", "#4ea874", "#e6b85c"],
    light: ["#fcf9f2", "#e7f0ea", "#b3242b", "#1d6b45", "#b88214"],
  });

  const auroraDoc = JSON.parse(
    fs.readFileSync(
      path.join(REPO_ROOT, "official/aurora-night-theme/themes/aurora-night.json"),
      "utf8",
    ),
  );
  const auroraSwatch = extractThemeSwatch(auroraDoc);
  assert.deepEqual(auroraSwatch, {
    dark: ["#070c14", "#162438", "#2dd4bf", "#38bdf8", "#a78bfa"],
    light: ["#f5f9fc", "#e4f0f7", "#0d9488", "#0284c7", "#7c3aed"],
  });

  const sha = "d".repeat(64);
  const manifest = {
    ...sampleManifest("0.1.0"),
    id: "vibex-ai.aurora-night-theme",
    slug: "aurora-night-theme",
    publisher: "vibex-ai",
  };
  const indexed = buildCatalogEntryFromReleases({
    repoMeta: {
      owner: "vibex-ai",
      repo: "vibex-plugins",
      repositoryUrl: "https://github.com/vibex-ai/vibex-plugins",
      subpath: "official/aurora-night-theme",
      stars: 1,
      trustTier: "official",
      expectedId: "vibex-ai.aurora-night-theme",
      expectedSlug: "aurora-night-theme",
    },
    releases: [
      {
        tag_name: "aurora-night-theme-v0.1.0",
        draft: false,
        prerelease: false,
        published_at: "2026-12-25T00:00:00Z",
        assets: [
          {
            name: "aurora-night-theme-0.1.0.vbxpkg",
            size: 16384,
            download_count: 2,
            browser_download_url:
              "https://github.com/vibex-ai/vibex-plugins/releases/download/aurora-night-theme-v0.1.0/aurora-night-theme-0.1.0.vbxpkg",
          },
        ],
      },
    ],
    advisories: [],
    manifestByTag: new Map([["aurora-night-theme-v0.1.0", manifest]]),
    checksumsByTag: new Map([
      ["aurora-night-theme-v0.1.0", parseChecksumsSha256(`${sha}  aurora-night-theme-0.1.0.vbxpkg\n`)],
    ]),
    themeDocByTag: new Map([["aurora-night-theme-v0.1.0", auroraDoc]]),
  });
  assert.deepEqual(indexed.entry.themeSwatch, auroraSwatch);
});

test("validateManifest and buildCatalogEntryFromReleases support iconLight and iconDark variants", () => {
  const manifest = {
    schemaVersion: "vibex-plugin.v1",
    id: "acme.themed-tool",
    slug: "themed-tool",
    name: "Themed Tool",
    version: "1.0.0",
    minVibexVersion: "0.2.0",
    publisher: "acme",
    license: "MIT",
    description: "Dual-mode icon plugin",
    category: "productivity",
    icon: "assets/icon.svg",
    iconLight: "assets/icon-light.svg",
    iconDark: "assets/icon-dark.svg",
  };
  assert.deepEqual(validateManifest(manifest), []);
  assert.ok(
    validateManifest({ ...manifest, iconLight: "../evil.svg" }).some(
      (e) => e.code === "plugin_manifest_icon_path_invalid",
    ),
  );
  const sha = "d".repeat(64);
  const entry = buildCatalogEntryFromReleases({
    repoMeta: {
      owner: "acme",
      repo: "vibex-plugin-themed-tool",
      repositoryUrl: "https://github.com/acme/vibex-plugin-themed-tool",
      subpath: "",
      stars: 0,
      trustTier: "community",
      expectedId: null,
      expectedSlug: null,
    },
    releases: [
      {
        tag_name: "v1.0.0",
        draft: false,
        prerelease: false,
        published_at: "2026-12-26T00:00:00Z",
        assets: [
          {
            name: "themed-tool-1.0.0.vbxpkg",
            size: 1024,
            download_count: 1,
            browser_download_url:
              "https://github.com/acme/vibex-plugin-themed-tool/releases/download/v1.0.0/themed-tool-1.0.0.vbxpkg",
          },
        ],
      },
    ],
    advisories: [],
    manifestByTag: new Map([["v1.0.0", manifest]]),
    checksumsByTag: new Map([["v1.0.0", parseChecksumsSha256(`${sha}  themed-tool-1.0.0.vbxpkg\n`)]]),
  });
  assert.equal(
    entry.iconLightUrl,
    "https://raw.githubusercontent.com/acme/vibex-plugin-themed-tool/v1.0.0/assets/icon-light.svg",
  );
  assert.equal(
    entry.iconDarkUrl,
    "https://raw.githubusercontent.com/acme/vibex-plugin-themed-tool/v1.0.0/assets/icon-dark.svg",
  );
});

test("validateManifest accepts connector and other categories", () => {
  for (const category of ["connector", "other"]) {
    const manifest = {
      schemaVersion: "vibex-plugin.v1",
      id: "acme.sample-connector",
      slug: "sample-connector",
      name: "Sample Connector",
      version: "0.1.0",
      minVibexVersion: "0.2.0",
      publisher: "acme",
      license: "MIT",
      description: "Sample connector category validation",
      category,
    };
    assert.deepEqual(validateManifest(manifest), []);
  }
});

test("validateManifest validates backgroundEntry, webhooks, schedules, imChannels, and gatewayFilters", () => {
  const valid = {
    schemaVersion: "vibex-plugin.v1",
    id: "acme.enterprise-guard",
    slug: "enterprise-guard",
    name: "Enterprise Guard",
    version: "0.1.0",
    minVibexVersion: "0.2.0",
    publisher: "acme",
    license: "MIT",
    description: "Validates v1.1 connector and Wasm gateway manifest fields.",
    category: "connector",
    contributes: {
      backgroundEntry: "bg/worker.js",
      webhooks: [
        {
          id: "events",
          authKind: "hmac_sha256",
          secretSetting: "webhookSecret",
          handlerTool: "handle_event",
        },
      ],
      schedules: [
        {
          id: "poll-status",
          intervalSecs: 120,
          toolName: "poll_status",
        },
      ],
      imChannels: [
        {
          id: "chat",
          displayName: "Chat",
          outboundTool: "send_msg",
        },
      ],
      gatewayFilters: [
        {
          id: "pii-guard",
          wasm: "wasm/filter.wasm",
          phases: ["request", "response"],
          maxFuel: 1_500_000,
        },
      ],
    },
    capabilities: {
      gateway: ["filter"],
    },
  };
  assert.deepEqual(validateManifest(valid), []);

  const missingCap = { ...valid, capabilities: {} };
  assert.ok(
    validateManifest(missingCap).some((e) => e.code === "plugin_gateway_capability_missing"),
  );

  const badSchedule = {
    ...valid,
    contributes: {
      ...valid.contributes,
      schedules: [{ id: "too-fast", intervalSecs: 10, toolName: "poll" }],
    },
  };
  assert.ok(
    validateManifest(badSchedule).some((e) => e.code === "plugin_manifest_schedule_invalid"),
  );
});

test("validateManifest validates contributes.cloudAssistants and packs official cloud assistant plugins", () => {
  const homeTmpBase = path.join(os.homedir(), "tmp");
  fs.mkdirSync(homeTmpBase, { recursive: true });
  const outDir = fs.mkdtempSync(path.join(homeTmpBase, "vibex-cloud-pack-"));
  try {
    for (const slug of ["manus-assistant", "muse-assistant", "dots-assistant"]) {
      const pluginDir = path.join(REPO_ROOT, "official", slug);
      const manifest = JSON.parse(
        fs.readFileSync(path.join(pluginDir, "vibex-plugin.json"), "utf8"),
      );
      assert.deepEqual(validateManifest(manifest), [], `${slug} manifest should validate cleanly`);
      assert.equal(manifest.contributes.cloudAssistants.length, 1);

      const packed = packPluginDirectory({ pluginDir, outDir });
      assert.ok(fs.existsSync(packed.archivePath), `${slug} archive should be written`);
      assert.match(packed.sha256, /^[0-9a-f]{64}$/);
    }

    const badCloud = {
      schemaVersion: "vibex-plugin.v1",
      id: "acme.bad-cloud",
      slug: "bad-cloud",
      name: "Bad Cloud",
      version: "0.1.0",
      minVibexVersion: "0.2.0",
      publisher: "acme",
      license: "MIT",
      description: "Invalid cloud assistant declaration",
      category: "connector",
      contributes: {
        cloudAssistants: [
          {
            id: "bad",
            displayName: "Bad",
            auth: { kind: "oauth_pkce" },
            execution: {
              runtime: "mcp_server",
              mcpServerId: "missing-server",
              verifyAccountTool: "v",
              readConversationTool: "r",
              sendMessageTool: "s",
            },
          },
        ],
      },
    };
    const codes = new Set(validateManifest(badCloud).map((e) => e.code));
    assert.ok(codes.has("plugin_manifest_cloud_assistant_oauth_missing"));
    assert.ok(codes.has("plugin_manifest_cloud_assistant_mcp_missing"));
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});

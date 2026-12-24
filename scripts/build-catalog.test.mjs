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
  parseChecksumsSha256,
  splitDateWindow,
} from "./build-catalog.mjs";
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

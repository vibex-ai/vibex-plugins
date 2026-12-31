#!/usr/bin/env node
/**
 * Official Vibex Muse Cloud Assistant stdio MCP bridge (Node.js 22+, zero dependencies).
 *
 * Bridges Vibex's provider-neutral Cloud Assistant tool contract onto a local
 * `mused` companion binary running strictly inside Vibex's isolated per-account
 * directory (`VIBEX_CLOUD_ACCOUNT_DIR`), with zero access to project workspaces:
 * - `mused mcp --enable-raw` for status, threads, history, file upload/download,
 *   and egress approval APIs
 * - `mused acp --mode ask` (with local fs/terminal/context/skills disabled) for
 *   real-time token-by-token streaming over Muse's `chat.subscribe` delta stream
 *
 * On first use, automatically downloads and SHA-256-verifies the pinned `mused`
 * companion binary into a shared cache under the cloud-assistants runtime root
 * unless the user supplies a custom `musedPath` override.
 */

import { spawn } from "node:child_process";
import crypto from "node:crypto";
import { createReadStream, realpathSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const PLUGIN_VERSION = "0.1.4";
const CALL_TIMEOUT_MS = 60_000;
const SLOW_TIMEOUT_MS = 180_000;
const DOWNLOAD_TIMEOUT_MS = 120_000;
const ACP_DISPATCH_GRACE_MS = 700;
const MAX_ARCHIVE_BYTES = 64 * 1024 * 1024;
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const SIGN_IN_OUTPUT_CAP = 64 * 1024;
const MAX_STREAM_ALIASES = 500;
const MAX_CACHED_CHOICES = 500;
const MAX_WIDGET_EXTRACT_DEPTH = 8;
const MAX_PICK_CHOICES = 20;
const MAX_PICK_LABEL_CHARS = 500;

const MUSED_VERSION = "0.3.1";
const MUSED_RELEASE_BASE = `https://github.com/yodeput/mused/releases/download/v${MUSED_VERSION}`;

const MUSED_BUILDS = {
  "darwin-arm64": {
    file: `mused-${MUSED_VERSION}-aarch64-apple-darwin.tar.gz`,
    sha256: "be704afb373bb56acba550db5b9127fb1b3ebdbb39e4f4f020c592468483b7fe",
    archive: "tar.gz",
    binName: "mused",
  },
  "darwin-x64": {
    file: `mused-${MUSED_VERSION}-x86_64-apple-darwin.tar.gz`,
    sha256: "119b1eb85b218ba0021b08485f1e88947e948c8c4997382d70f61cca6f280f47",
    archive: "tar.gz",
    binName: "mused",
  },
  "linux-arm64": {
    file: `mused-${MUSED_VERSION}-aarch64-unknown-linux-musl.tar.gz`,
    sha256: "6fe5b4619232acb8a2d2e16d7909bbcdfd1337c6ba4ac21a9b1fc40b35f53426",
    archive: "tar.gz",
    binName: "mused",
  },
  "linux-x64": {
    file: `mused-${MUSED_VERSION}-x86_64-unknown-linux-musl.tar.gz`,
    sha256: "406309ed44c237478bab2125ae113c3201805cffa9563c9bc56cae443b253233",
    archive: "tar.gz",
    binName: "mused",
  },
  "win32-x64": {
    file: `mused-${MUSED_VERSION}-x86_64-pc-windows-msvc.zip`,
    sha256: "d0cc85d007ba4c68207715a817f1e6f667493a4b23c154ad98d31d2f8144eaab",
    archive: "zip",
    binName: "mused.exe",
  },
};

const ENDED_STATUSES = new Set([
  "completed",
  "complete",
  "done",
  "failed",
  "error",
  "cancelled",
  "canceled",
  "interrupted",
]);

const MIME_TO_EXT = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "image/bmp": ".bmp",
  "image/avif": ".avif",
  "image/heic": ".heic",
  "image/heif": ".heif",
  "image/tiff": ".tiff",
  "image/svg+xml": ".svg",
};

const EXT_TO_MIME = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  jfif: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  bmp: "image/bmp",
  avif: "image/avif",
  heic: "image/heic",
  heif: "image/heif",
  tif: "image/tiff",
  tiff: "image/tiff",
  svg: "image/svg+xml",
};

const ATTACHED_MARKER_GLOBAL_RE = /\[Attached (image|file): ([^\]\n]+)\]/g;
const TRAILING_ATTACHED_MARKERS_RE = /(?:\n*\[Attached (?:image|file): [^\]\n]*\])+\s*$/;
const HATCH_WIDGET_OWN_LINE_RE = /^[ \t]*\[\[hatch_widget:\s*([A-Za-z0-9_-]+)\s*\]\][ \t]*$/;
const HATCH_WIDGET_INLINE_RE = /\[\[hatch_widget:\s*([A-Za-z0-9_-]+)\s*\]\]/g;
const HATCH_WIDGET_EMBED_RE = /\[\[hatch_widget:\s*([A-Za-z0-9_-]+)\s*\]\]/;
const WIDGET_ID_RE =
  /\b(widget-[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}|widget-[A-Za-z0-9][A-Za-z0-9_-]*|w_[A-Za-z0-9_-]+)\b/;
const PICK_CARD_FENCE_RE = /(?:^|\n)`{3,}vibex-card(?:[ \t]+|:)pick(?:\s|$)/i;
const CODE_FENCE_LINE_RE = /^ {0,3}(`{3,}|~{3,})/;

const ACCOUNT_DIR = process.env.VIBEX_CLOUD_ACCOUNT_DIR || process.cwd();
const CONFIG_DIR = path.join(ACCOUNT_DIR, "config");
const DATA_DIR = path.join(ACCOUNT_DIR, "data");
const FILES_DIR = path.join(ACCOUNT_DIR, "files");
const AUTH_FILE_PATH = path.join(CONFIG_DIR, "accounts", "default", "auth.json");
const STREAM_ALIASES_PATH = path.join(DATA_DIR, "stream-aliases.json");
const CHOICE_CACHE_PATH = path.join(DATA_DIR, "widget-choices.json");
const MANAGED_BIN_ROOT = path.join(path.dirname(ACCOUNT_DIR), ".bin", "mused");

function asObj(val) {
  return val && typeof val === "object" && !Array.isArray(val) ? val : {};
}

function asArr(val) {
  return Array.isArray(val) ? val : [];
}

function nonEmptyStr(val) {
  return typeof val === "string" && val.trim().length > 0 ? val.trim() : null;
}

function stableId(val) {
  const s = nonEmptyStr(val);
  if (!s || /redacted|\*{3}/i.test(s)) return null;
  return s;
}

function parseTimestampMs(val) {
  if (typeof val === "number" && Number.isFinite(val)) {
    return val > 10_000_000_000 ? Math.trunc(val) : Math.trunc(val * 1000);
  }
  if (typeof val === "string") {
    const t = val.trim();
    if (!t) return null;
    if (/^\d+$/.test(t)) {
      const n = Number(t);
      if (Number.isFinite(n)) return n > 10_000_000_000 ? Math.trunc(n) : Math.trunc(n * 1000);
    }
    const ms = Date.parse(t);
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

function parseMeta(payload) {
  const raw = payload && payload.metadata;
  if (typeof raw === "string") {
    try {
      return asObj(JSON.parse(raw));
    } catch {
      return {};
    }
  }
  return asObj(raw);
}

function buildMusedEnv() {
  return {
    ...process.env,
    MUSED_CONFIG_DIR: CONFIG_DIR,
    MUSED_DATA_DIR: DATA_DIR,
    MUSED_DOWNLOAD_DIR: FILES_DIR,
  };
}

function buildMusedAcpEnv() {
  return {
    ...buildMusedEnv(),
    MUSED_SESSION_ISOLATION: "0",
    MUSED_AUTO_CONTEXT_FILES: "0",
    MUSED_AUTO_SKILLS_CATALOG: "0",
    MUSED_AUTO_OPEN_BROWSER_PREVIEW: "0",
    MUSED_DESKTOP_TOOLS: "0",
    MUSED_MCP_INHERIT_DESKTOP_ENV: "0",
    MUSED_APPEND_PROMPT: "",
  };
}

async function ensureAccountDirs() {
  await Promise.all([
    fs.mkdir(CONFIG_DIR, { recursive: true, mode: 0o700 }),
    fs.mkdir(DATA_DIR, { recursive: true, mode: 0o700 }),
    fs.mkdir(FILES_DIR, { recursive: true, mode: 0o700 }),
  ]);
  try {
    return await fs.realpath(FILES_DIR);
  } catch {
    return FILES_DIR;
  }
}

async function fileExistsRegular(filePath) {
  try {
    const stat = await fs.lstat(filePath);
    return stat.isFile() && !stat.isSymbolicLink();
  } catch {
    return false;
  }
}

async function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const stream = createReadStream(filePath);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolve(hash.digest("hex")));
  });
}

function runCommand(command, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: opts.cwd,
      env: opts.env || process.env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer =
      opts.timeoutMs && opts.timeoutMs > 0
        ? setTimeout(() => {
            timedOut = true;
            child.kill();
          }, opts.timeoutMs)
        : null;

    child.stdout.on("data", (chunk) => {
      stdout = (stdout + chunk.toString("utf8")).slice(-SIGN_IN_OUTPUT_CAP);
    });
    child.stderr.on("data", (chunk) => {
      stderr = (stderr + chunk.toString("utf8")).slice(-SIGN_IN_OUTPUT_CAP);
    });
    child.on("error", (err) => {
      if (timer) clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      if (timer) clearTimeout(timer);
      if (timedOut) {
        reject(new Error(`command '${command}' timed out after ${opts.timeoutMs}ms`));
        return;
      }
      resolve({ code, stdout, stderr });
    });
  });
}

async function downloadFile(url, destPath) {
  // Prefer `curl` when present so standard HTTPS_PROXY / ALL_PROXY env vars work out of the box.
  try {
    const res = await runCommand(
      "curl",
      [
        "-fsSL",
        "--proto",
        "=https",
        "--max-time",
        String(Math.ceil(DOWNLOAD_TIMEOUT_MS / 1000)),
        "--max-filesize",
        String(MAX_ARCHIVE_BYTES),
        "-o",
        destPath,
        url,
      ],
      { timeoutMs: DOWNLOAD_TIMEOUT_MS + 5_000 },
    );
    if (res.code === 0 && (await fileExistsRegular(destPath))) {
      return;
    }
    throw new Error(res.stderr.trim() || `curl exited with code ${res.code}`);
  } catch (err) {
    await fs.rm(destPath, { force: true }).catch(() => {});
    if (!err) {
      throw new Error(`failed to download ${url}`);
    }
  }

  const response = await fetch(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} downloading ${url}`);
  }
  const contentLen = Number(response.headers.get("content-length") || 0);
  if (contentLen > MAX_ARCHIVE_BYTES) {
    throw new Error(`mused archive exceeds ${MAX_ARCHIVE_BYTES} byte safety ceiling`);
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of response.body || []) {
    total += chunk.length;
    if (total > MAX_ARCHIVE_BYTES) {
      throw new Error(`mused archive exceeds ${MAX_ARCHIVE_BYTES} byte safety ceiling`);
    }
    chunks.push(chunk);
  }
  await fs.writeFile(destPath, Buffer.concat(chunks), { mode: 0o600 });
}

async function findBinaryRecursive(dir, binName, maxDepth = 4) {
  if (maxDepth < 0) return null;
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isFile() && entry.name === binName) {
      return full;
    }
    if (entry.isDirectory()) {
      const found = await findBinaryRecursive(full, binName, maxDepth - 1);
      if (found) return found;
    }
  }
  return null;
}

async function extractArchive(archivePath, archiveKind, extractDir) {
  await fs.mkdir(extractDir, { recursive: true, mode: 0o700 });
  if (archiveKind === "tar.gz") {
    const res = await runCommand("tar", ["-xzf", archivePath, "-C", extractDir], {
      timeoutMs: 60_000,
    });
    if (res.code !== 0) {
      throw new Error(`failed to extract tar.gz: ${res.stderr.trim() || `exit ${res.code}`}`);
    }
    return;
  }
  if (archiveKind === "zip") {
    const psCmd = `Expand-Archive -LiteralPath '${archivePath.replace(/'/g, "''")}' -DestinationPath '${extractDir.replace(/'/g, "''")}' -Force`;
    const res = await runCommand(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", psCmd],
      { timeoutMs: 60_000 },
    );
    if (res.code !== 0) {
      throw new Error(`failed to extract zip: ${res.stderr.trim() || `exit ${res.code}`}`);
    }
    return;
  }
  throw new Error(`unsupported archive format: ${archiveKind}`);
}

let inFlightInstall = null;

async function installManagedMused(build) {
  const versionDir = path.join(MANAGED_BIN_ROOT, `v${MUSED_VERSION}`);
  const targetBin = path.join(versionDir, build.binName);
  if (await fileExistsRegular(targetBin)) {
    return targetBin;
  }

  await fs.mkdir(MANAGED_BIN_ROOT, { recursive: true, mode: 0o700 });
  const stagingDir = path.join(MANAGED_BIN_ROOT, `.staging-${crypto.randomUUID()}`);
  const archivePath = path.join(stagingDir, build.file);
  const extractDir = path.join(stagingDir, "extract");

  await fs.mkdir(stagingDir, { recursive: true, mode: 0o700 });
  try {
    const url = `${MUSED_RELEASE_BASE}/${build.file}`;
    await downloadFile(url, archivePath);

    const actualSha = await sha256File(archivePath);
    if (actualSha !== build.sha256) {
      throw new Error(
        `SHA-256 mismatch for ${build.file} (expected ${build.sha256}, got ${actualSha})`,
      );
    }

    await extractArchive(archivePath, build.archive, extractDir);
    const extractedBin = await findBinaryRecursive(extractDir, build.binName);
    if (!extractedBin) {
      throw new Error(`extracted archive ${build.file} did not contain ${build.binName}`);
    }

    await fs.mkdir(versionDir, { recursive: true, mode: 0o700 });
    if (process.platform !== "win32") {
      await fs.chmod(extractedBin, 0o755);
    }

    const tmpDest = path.join(versionDir, `.${build.binName}.${crypto.randomUUID()}`);
    await fs.copyFile(extractedBin, tmpDest);
    if (process.platform !== "win32") {
      await fs.chmod(tmpDest, 0o755);
    }
    try {
      await fs.rename(tmpDest, targetBin);
    } catch (renameErr) {
      await fs.rm(tmpDest, { force: true }).catch(() => {});
      if (!(await fileExistsRegular(targetBin))) {
        throw renameErr;
      }
    }
    return targetBin;
  } finally {
    await fs.rm(stagingDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function ensureMusedBinary() {
  const customPath = nonEmptyStr(process.env.MUSED_BIN);
  if (customPath) {
    return customPath;
  }

  const key = `${process.platform}-${process.arch}`;
  const build = MUSED_BUILDS[key];
  if (!build) {
    throw new Error(
      `Unsupported platform for automatic mused download (${key}). Install mused manually and set musedPath in Muse plugin settings.`,
    );
  }

  const cachedBin = path.join(MANAGED_BIN_ROOT, `v${MUSED_VERSION}`, build.binName);
  if (await fileExistsRegular(cachedBin)) {
    return cachedBin;
  }

  if (!inFlightInstall) {
    inFlightInstall = installManagedMused(build).finally(() => {
      inFlightInstall = null;
    });
  }
  try {
    return await inFlightInstall;
  } catch (err) {
    const detail = err && err.message ? err.message : String(err);
    throw new Error(
      `unreachable: Failed to download and verify mused v${MUSED_VERSION}: ${detail}. You can also install mused manually and set musedPath in Muse plugin settings.`,
    );
  }
}

function extractCliError(output) {
  const start = output.indexOf("{");
  if (start < 0) return null;
  try {
    const parsed = asObj(JSON.parse(output.slice(start)));
    return nonEmptyStr(parsed.error) || nonEmptyStr(parsed.message);
  } catch {
    return null;
  }
}

async function runBrowserSignIn(binPath, timeoutSeconds) {
  const realFilesDir = await ensureAccountDirs();

  const secs = Math.max(20, Math.min(75, Math.trunc(timeoutSeconds)));
  const res = await runCommand(
    binPath,
    ["--json", "login", "--no-attach", "--timeout", String(secs)],
    {
      cwd: realFilesDir,
      env: buildMusedEnv(),
      timeoutMs: (secs + 5) * 1000,
    },
  );
  // Exit code 5 means credentials were saved before the sleeping remote VM finished waking.
  if (res.code === 0 || res.code === 5) {
    return;
  }
  const reason =
    extractCliError(res.stdout) ||
    extractCliError(res.stderr) ||
    (res.stderr.trim().split("\n").at(-1) || "").trim();
  if (/\bbrowser\b.*\b(?:not found|no |install)|no (?:chrom|supported browser)|\bdisplay\b/i.test(reason)) {
    throw new Error(
      `signed_out: Browser sign-in could not open on this host (${reason}). Complete sign-in on a machine with a browser or run \`MUSED_CONFIG_DIR="${CONFIG_DIR}" "${binPath}" login\`.`,
    );
  }
  throw new Error(
    `signed_out: ${reason || "Muse browser sign-in did not complete. Click Connect again to retry."}`,
  );
}

async function readSavedVmId() {
  try {
    const raw = await fs.readFile(AUTH_FILE_PATH, "utf8");
    return stableId(asObj(JSON.parse(raw)).vm_id);
  } catch {
    return null;
  }
}

function classifyMuseError(answer) {
  if (answer.ok !== false) return null;
  const code = String(answer.code || "").toLowerCase();
  const message = nonEmptyStr(answer.error) || nonEmptyStr(answer.message) || "Muse rejected the request";
  if (code === "auth_error" || /\b(?:401|403|unauthorized)\b/i.test(message)) {
    return new Error("signed_out: " + message);
  }
  if (code === "vm_unavailable") {
    return new Error("unreachable: " + message);
  }
  if (/\b404\b|not found/i.test(message)) {
    return new Error("not_found: " + message);
  }
  if (code === "invalid_arguments" || code === "path_not_allowed") {
    return new Error(message);
  }
  return new Error("unreachable: " + message);
}

function sanitizeRemotePath(value) {
  const raw = nonEmptyStr(value);
  if (!raw) return null;
  let cleaned = raw.replace(/^(?:file|sandbox):\/\//, "").replace(/^\/home\/hatch\//, "");
  if (/^[a-z][a-z0-9+.-]*:/i.test(cleaned) || cleaned.startsWith("/")) return null;
  const parts = cleaned.split("/");
  if (parts.some((p) => p === "" || p === "." || p === "..")) return null;
  return cleaned;
}

function sanitizeStagedImageName(filename, mimeType) {
  const mime = String(mimeType || "image/png").trim().toLowerCase();
  const fallbackExt = MIME_TO_EXT[mime] || ".png";
  const rawBase = nonEmptyStr(filename) ? path.basename(filename) : "";
  const rawExt = path.extname(rawBase).toLowerCase();
  const ext = EXT_TO_MIME[rawExt.replace(/^\./, "")] ? rawExt : fallbackExt;
  const rawStem = rawBase ? path.basename(rawBase, path.extname(rawBase)) : "image";
  const safeStem =
    rawStem
      .replace(/[^A-Za-z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "image";
  const shortId = crypto.randomUUID().slice(0, 8);
  return `out-${shortId}-${safeStem}${ext}`;
}

/**
 * Persistent remote-message-ID -> live-stream-message-ID alias map so that
 * messages streamed via `mused acp` reconcile seamlessly in-place with the
 * authoritative `muse_history` row without creating duplicate timeline items.
 */
class StreamAliasStore {
  constructor(filePath) {
    this.filePath = filePath;
    this.loaded = false;
    this.map = new Map();
  }

  async ensureLoaded() {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const raw = await fs.readFile(this.filePath, "utf8");
      const parsed = asObj(JSON.parse(raw));
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof k === "string" && typeof v === "string" && k && v) {
          this.map.set(k, v);
        }
      }
    } catch {
      // Fresh account with no alias file yet.
    }
  }

  resolve(remoteId) {
    return this.map.get(remoteId) || remoteId;
  }

  async bind(remoteId, liveId) {
    if (!remoteId || !liveId || remoteId === liveId) return;
    await this.ensureLoaded();
    if (this.map.has(remoteId)) {
      this.map.delete(remoteId);
    }
    this.map.set(remoteId, liveId);
    while (this.map.size > MAX_STREAM_ALIASES) {
      const oldest = this.map.keys().next().value;
      if (oldest === undefined) break;
      this.map.delete(oldest);
    }
    try {
      await fs.mkdir(path.dirname(this.filePath), { recursive: true, mode: 0o700 });
      const tmp = `${this.filePath}.${crypto.randomUUID()}.tmp`;
      const obj = Object.fromEntries(this.map.entries());
      await fs.writeFile(tmp, JSON.stringify(obj), { mode: 0o600 });
      await fs.rename(tmp, this.filePath);
    } catch {
      // Best-effort persistence.
    }
  }
}

const streamAliases = new StreamAliasStore(STREAM_ALIASES_PATH);

function normalizeChoiceLabel(raw) {
  if (typeof raw !== "string") return null;
  const cleaned = raw
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (!cleaned) return null;
  return cleaned.length > MAX_PICK_LABEL_CHARS
    ? cleaned.slice(0, MAX_PICK_LABEL_CHARS).trim()
    : cleaned;
}

function normalizeChoiceLabels(rawList) {
  const out = [];
  const seen = new Set();
  for (const item of asArr(rawList)) {
    const label = normalizeChoiceLabel(item);
    if (!label || seen.has(label)) continue;
    seen.add(label);
    out.push(label);
    if (out.length >= MAX_PICK_CHOICES) break;
  }
  return out;
}

function extractPromptBlocksText(prompt) {
  if (typeof prompt === "string") {
    return normalizeChoiceLabel(prompt);
  }
  if (!Array.isArray(prompt)) return null;
  const parts = [];
  for (const block of prompt) {
    if (typeof block === "string") {
      const text = normalizeChoiceLabel(block);
      if (text) parts.push(text);
      continue;
    }
    const rec = asObj(block);
    const blockType = String(rec.type || "").trim().toLowerCase();
    if (blockType && blockType !== "text") continue;
    const text = normalizeChoiceLabel(rec.text);
    if (text) parts.push(text);
  }
  return parts.length > 0 ? normalizeChoiceLabel(parts.join(" ")) : null;
}

function extractChoiceLabelFromItem(item) {
  if (typeof item === "string") {
    return normalizeChoiceLabel(item);
  }
  if (!item || typeof item !== "object" || Array.isArray(item)) {
    return null;
  }
  for (const key of ["label", "text", "title", "name", "value"]) {
    const label = normalizeChoiceLabel(item[key]);
    if (label) return label;
  }
  return extractPromptBlocksText(item.prompt);
}

function extractAcpPromptSuggestions(rawSuggestions) {
  const labels = [];
  for (const item of asArr(rawSuggestions)) {
    if (typeof item === "string") {
      labels.push(item);
      continue;
    }
    const rec = asObj(item);
    const fromPrompt = extractPromptBlocksText(rec.prompt);
    if (fromPrompt) {
      labels.push(fromPrompt);
      continue;
    }
    const fallback = extractChoiceLabelFromItem(rec);
    if (fallback) {
      labels.push(fallback);
    }
  }
  return normalizeChoiceLabels(labels);
}

function extractWidgetId(val) {
  if (typeof val !== "string" || !val) return null;
  const embedMatch = HATCH_WIDGET_EMBED_RE.exec(val);
  if (embedMatch && embedMatch[1]) {
    return embedMatch[1];
  }
  const idMatch = WIDGET_ID_RE.exec(val);
  return idMatch ? idMatch[1] : null;
}

function isOptionChoiceType(val) {
  return typeof val === "string" && /(?:option|choice)/i.test(val);
}

/**
 * Recursively extracts Muse choice/option widget definitions from event payloads,
 * walking objects, arrays, and JSON-encoded strings up to depth 8.
 * Returns Map<widgetIdOrEmpty, string[]>.
 */
function extractWidgetChoices(payload) {
  const out = new Map();

  const walk = (node, depth, inheritedWidgetId, inheritedOptionKind) => {
    if (node === null || node === undefined || depth > MAX_WIDGET_EXTRACT_DEPTH) {
      return;
    }
    if (typeof node === "string") {
      const trimmed = node.trim();
      if (
        depth < MAX_WIDGET_EXTRACT_DEPTH &&
        ((trimmed.startsWith("{") && trimmed.endsWith("}")) ||
          (trimmed.startsWith("[") && trimmed.endsWith("]")))
      ) {
        try {
          const parsed = JSON.parse(trimmed);
          walk(parsed, depth + 1, inheritedWidgetId, inheritedOptionKind);
        } catch {
          // Ignore non-JSON strings.
        }
      }
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node) {
        walk(item, depth + 1, inheritedWidgetId, inheritedOptionKind);
      }
      return;
    }
    if (typeof node !== "object") {
      return;
    }

    const ownWidgetId =
      [node.widget_id, node.widgetId, node.embed_token, node.embedToken, node.id, node.token]
        .map(extractWidgetId)
        .find(Boolean) || null;
    const effectiveWidgetId = ownWidgetId || inheritedWidgetId;
    const ownOptionKind =
      isOptionChoiceType(node.type) ||
      isOptionChoiceType(node.kind) ||
      isOptionChoiceType(node.widget_type) ||
      isOptionChoiceType(node.widgetType);
    const effectiveOptionKind = ownOptionKind || inheritedOptionKind;

    for (const listKey of ["options", "choices"]) {
      const rawList = node[listKey];
      if (!Array.isArray(rawList) || rawList.length === 0) continue;
      const labels = normalizeChoiceLabels(rawList.map(extractChoiceLabelFromItem));
      if (labels.length === 0) continue;
      if (effectiveWidgetId) {
        out.set(effectiveWidgetId, labels);
      } else if (effectiveOptionKind) {
        out.set("", labels);
      }
    }

    for (const [key, value] of Object.entries(node)) {
      if (key === "options" || key === "choices") continue;
      const keyWidgetId = extractWidgetId(key);
      walk(value, depth + 1, keyWidgetId || effectiveWidgetId, effectiveOptionKind);
    }
  };

  walk(payload, 0, null, false);
  return out;
}

function escapePickCell(label) {
  return label.replace(/\|/g, "\\|");
}

function choosePickFence(lines) {
  let maxRun = 2;
  for (const line of lines) {
    const matches = line.match(/`{3,}/g);
    if (!matches) continue;
    for (const m of matches) {
      if (m.length > maxRun) maxRun = m.length;
    }
  }
  return "`".repeat(maxRun + 1);
}

/**
 * Formats an array of option labels into a Vibex inline `vibex-card pick`
 * fenced Markdown block that renders as clickable choice buttons across
 * Desktop, Mobile, and TUI.
 */
function formatPickCard(options) {
  const labels = normalizeChoiceLabels(options);
  if (labels.length === 0) return "";
  const rows = labels.map((label) => `| ${escapePickCell(label)} |`);
  const fence = choosePickFence(rows);
  return [`${fence}vibex-card pick`, "| Option |", "| --- |", ...rows, fence].join("\n");
}

function hasPickCard(text) {
  return typeof text === "string" && PICK_CARD_FENCE_RE.test(text);
}

function appendPickCard(text, choices) {
  const card = formatPickCard(choices);
  const trimmed = typeof text === "string" ? text.trim() : "";
  if (!card) return trimmed;
  if (hasPickCard(trimmed)) return trimmed;
  if (!trimmed) return card;
  return `${trimmed}\n\n${card}`;
}

function renderAssistantWidgetText(
  rawText,
  choicesByWidget = new Map(),
  fallbackChoices = [],
  ownChoices = [],
) {
  const normalizedText = typeof rawText === "string" ? rawText.replace(/\r\n?/g, "\n") : "";
  const map = choicesByWidget instanceof Map ? choicesByWidget : new Map();
  const fallback = normalizeChoiceLabels(fallbackChoices);
  const own = normalizeChoiceLabels(ownChoices);

  const lines = normalizedText.split("\n");
  const outLines = [];
  let activeFenceChar = null;
  let activeFenceLen = 0;
  let sawWidgetToken = false;
  let injectedCard = false;
  let usedFallback = false;

  const resolveChoicesForId = (widgetId) => {
    const exact = map.get(widgetId);
    if (Array.isArray(exact) && exact.length > 0) {
      return exact;
    }
    if (!usedFallback) {
      const unnamed = map.get("");
      if (Array.isArray(unnamed) && unnamed.length > 0) {
        usedFallback = true;
        return unnamed;
      }
      if (fallback.length > 0) {
        usedFallback = true;
        return fallback;
      }
    }
    return null;
  };

  for (const line of lines) {
    const fenceMatch = CODE_FENCE_LINE_RE.exec(line);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      const fenceChar = marker[0];
      const fenceLen = marker.length;
      if (!activeFenceChar) {
        activeFenceChar = fenceChar;
        activeFenceLen = fenceLen;
      } else if (
        fenceChar === activeFenceChar &&
        fenceLen >= activeFenceLen &&
        line.trim().slice(fenceLen).trim().length === 0
      ) {
        activeFenceChar = null;
        activeFenceLen = 0;
      }
      outLines.push(line);
      continue;
    }

    if (activeFenceChar) {
      outLines.push(line);
      continue;
    }

    const ownLineMatch = HATCH_WIDGET_OWN_LINE_RE.exec(line);
    if (ownLineMatch) {
      sawWidgetToken = true;
      const widgetId = ownLineMatch[1];
      const choices = resolveChoicesForId(widgetId);
      const card = choices ? formatPickCard(choices) : "";
      if (card) {
        if (outLines.length > 0 && outLines[outLines.length - 1] !== "") {
          outLines.push("");
        }
        outLines.push(card);
        outLines.push("");
        injectedCard = true;
      }
      continue;
    }

    HATCH_WIDGET_INLINE_RE.lastIndex = 0;
    if (HATCH_WIDGET_INLINE_RE.test(line)) {
      sawWidgetToken = true;
      const inlineCards = [];
      HATCH_WIDGET_INLINE_RE.lastIndex = 0;
      const cleanedLine = line
        .replace(HATCH_WIDGET_INLINE_RE, (_m, widgetId) => {
          const choices = resolveChoicesForId(widgetId);
          const card = choices ? formatPickCard(choices) : "";
          if (card) {
            inlineCards.push(card);
            injectedCard = true;
          }
          return "";
        })
        .replace(/[ \t]{2,}/g, " ")
        .trimEnd();
      if (cleanedLine.trim()) {
        outLines.push(cleanedLine);
      }
      for (const card of inlineCards) {
        if (outLines.length > 0 && outLines[outLines.length - 1] !== "") {
          outLines.push("");
        }
        outLines.push(card);
        outLines.push("");
      }
      continue;
    }

    outLines.push(line);
  }

  let result = outLines.join("\n");
  if (sawWidgetToken) {
    result = result.replace(/\n{3,}/g, "\n\n");
  }
  result = result.trim();

  if (!injectedCard && !hasPickCard(result)) {
    if (own.length > 0) {
      result = appendPickCard(result, own);
    } else if (fallback.length > 0) {
      result = appendPickCard(result, fallback);
    }
  }

  return { text: result, sawWidgetToken, injectedCard };
}

/**
 * Persistent bounded cache of messageId -> choice labels so live ACP
 * `prompt_suggestions_update` options survive subsequent `muse_history` polls
 * even when Muse history omits widget definitions for that turn.
 */
class ChoiceCacheStore {
  constructor(filePath) {
    this.filePath = filePath;
    this.loaded = false;
    this.map = new Map();
  }

  async ensureLoaded() {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const raw = await fs.readFile(this.filePath, "utf8");
      const parsed = asObj(JSON.parse(raw));
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof k !== "string" || !k) continue;
        const labels = normalizeChoiceLabels(v);
        if (labels.length > 0) {
          this.map.set(k, labels);
        }
      }
    } catch {
      // Fresh account with no cached choices yet.
    }
  }

  get(messageId) {
    if (!messageId) return null;
    return this.map.get(messageId) || null;
  }

  getForIds(...ids) {
    for (const id of ids) {
      if (!id) continue;
      const hit = this.map.get(id);
      if (hit && hit.length > 0) return hit;
    }
    return null;
  }

  async set(messageId, choices) {
    return this.setMany([messageId], choices);
  }

  async setMany(messageIds, choices) {
    const labels = normalizeChoiceLabels(choices);
    const validIds = asArr(messageIds)
      .map((id) => nonEmptyStr(id))
      .filter(Boolean);
    if (labels.length === 0 || validIds.length === 0) return;
    await this.ensureLoaded();
    for (const id of validIds) {
      if (this.map.has(id)) {
        this.map.delete(id);
      }
      this.map.set(id, labels);
    }
    while (this.map.size > MAX_CACHED_CHOICES) {
      const oldest = this.map.keys().next().value;
      if (oldest === undefined) break;
      this.map.delete(oldest);
    }
    if (!this.filePath) return;
    try {
      await fs.mkdir(path.dirname(this.filePath), { recursive: true, mode: 0o700 });
      const tmp = `${this.filePath}.${crypto.randomUUID()}.tmp`;
      const obj = Object.fromEntries(this.map.entries());
      await fs.writeFile(tmp, JSON.stringify(obj), { mode: 0o600 });
      await fs.rename(tmp, this.filePath);
    } catch {
      // Best-effort persistence.
    }
  }
}

const choiceCache = new ChoiceCacheStore(CHOICE_CACHE_PATH);

class MusedRpcClient {
  constructor() {
    this.child = null;
    this.rl = null;
    this.nextId = 1;
    this.pending = new Map();
    this.queue = Promise.resolve();
    this.mainThreadId = null;
    this.knownThreadIds = new Set();
    this.growingSignatures = new Map();
  }

  async ensureStarted() {
    if (this.child && !this.child.killed && this.child.exitCode === null) {
      return;
    }
    const realFilesDir = await ensureAccountDirs();
    const bin = await ensureMusedBinary();
    const child = spawn(bin, ["mcp", "--enable-raw"], {
      cwd: realFilesDir,
      env: buildMusedEnv(),
      stdio: ["pipe", "pipe", "ignore"],
    });
    this.child = child;
    this.pending.clear();

    const failAll = (reason) => {
      for (const [, entry] of this.pending) {
        clearTimeout(entry.timer);
        entry.reject(new Error("unreachable: " + reason));
      }
      this.pending.clear();
      if (this.child === child) {
        this.child = null;
      }
    };

    child.on("error", (err) => {
      const hint =
        err && err.code === "ENOENT"
          ? `Muse binary ('${bin}') could not be executed. Check musedPath in Muse plugin settings.`
          : String(err && err.message ? err.message : err);
      failAll(hint);
    });
    child.on("exit", (code, signal) => {
      failAll(`mused mcp exited (${signal || code})`);
    });

    this.rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
    this.rl.on("line", (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      let msg;
      try {
        msg = JSON.parse(trimmed);
      } catch {
        return;
      }
      if (msg && typeof msg.id === "number" && this.pending.has(msg.id)) {
        const entry = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        clearTimeout(entry.timer);
        if (msg.error) {
          entry.reject(new Error(nonEmptyStr(msg.error.message) || "mused JSON-RPC error"));
        } else {
          entry.resolve(msg.result);
        }
      }
    });

    await this.rawRpc(
      "initialize",
      {
        protocolVersion: "2024-11-05",
        capabilities: {},
        clientInfo: { name: "vibex-muse-assistant", version: PLUGIN_VERSION },
      },
      CALL_TIMEOUT_MS,
    );
    this.notify("notifications/initialized", {});
  }

  notify(method, params) {
    if (!this.child || !this.child.stdin || this.child.stdin.destroyed) return;
    this.child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");
  }

  rawRpc(method, params, timeoutMs) {
    return new Promise((resolve, reject) => {
      if (!this.child || !this.child.stdin || this.child.stdin.destroyed) {
        reject(new Error("unreachable: mused process is not running"));
        return;
      }
      const id = this.nextId++;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`unreachable: mused '${method}' timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    });
  }

  callTool(name, args, timeoutMs = CALL_TIMEOUT_MS, checkFailed = true) {
    const run = async () => {
      await this.ensureStarted();
      const raw = asObj(
        await this.rawRpc("tools/call", { name, arguments: args || {} }, timeoutMs),
      );
      let answer = raw.structuredContent;
      if (!answer || typeof answer !== "object") {
        const firstText = nonEmptyStr(asObj(asArr(raw.content)[0]).text);
        if (firstText) {
          try {
            answer = JSON.parse(firstText);
          } catch {
            answer = { ok: false, error: firstText };
          }
        } else {
          answer = {};
        }
      }
      const rec = asObj(answer);
      if (checkFailed) {
        const err = classifyMuseError(rec);
        if (err) throw err;
      }
      return rec;
    };
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => {});
    return next;
  }

  async rawMethod(method, args = {}) {
    const res = await this.callTool("muse_raw", { method, ...args, timeout: 30 }, CALL_TIMEOUT_MS);
    return res.result;
  }

  reset() {
    if (this.child && !this.child.killed) {
      this.child.kill();
    }
    this.child = null;
  }

  close() {
    this.reset();
  }
}

function mapAcpToolStatus(raw) {
  const st = String(raw || "").trim().toLowerCase();
  if (st === "failed" || st === "error") return "failed";
  if (st === "completed" || st === "done") return "completed";
  return "in_progress";
}

function extractAcpToolContentText(content, locations) {
  const parts = [];
  for (const block of asArr(content)) {
    const rec = asObj(block);
    const kind = String(rec.type || "").trim().toLowerCase();
    if (kind === "diff") {
      const p = nonEmptyStr(rec.path);
      if (p) parts.push(`Updated ${p}`);
      continue;
    }
    if (kind === "session") {
      const title = nonEmptyStr(rec.title) || nonEmptyStr(rec.sessionId);
      if (title) parts.push(`Subagent: ${title}`);
      continue;
    }
    const text =
      nonEmptyStr(asObj(rec.content).text) || nonEmptyStr(rec.text) || nonEmptyStr(rec.summary);
    if (text) parts.push(text);
  }
  if (parts.length === 0) {
    const locPaths = asArr(locations)
      .map((loc) => {
        const rec = asObj(loc);
        const p = nonEmptyStr(rec.path);
        if (!p) return null;
        return typeof rec.line === "number" ? `${p}:${rec.line}` : p;
      })
      .filter(Boolean);
    if (locPaths.length > 0) {
      parts.push(locPaths.join(", "));
    }
  }
  return parts.join("\n").trim();
}

function formatPlanEntriesDetail(entries) {
  const lines = [];
  for (const raw of asArr(entries)) {
    const rec = asObj(raw);
    const content = nonEmptyStr(rec.content);
    if (!content) continue;
    const st = String(rec.status || "pending").trim().toLowerCase();
    const marker =
      st === "completed" || st === "done"
        ? "[x]"
        : st === "in_progress"
          ? "[~]"
          : "[ ]";
    lines.push(`${marker} ${content}`);
  }
  return lines.join("\n");
}

/**
 * Isolated `mused acp` streaming client for real-time token-by-token deltas
 * via Muse's `chat.subscribe` WebSocket lane. Runs strictly inside `FILES_DIR`
 * with local fs/terminal/context/skills capabilities disabled.
 */
class MusedAcpStreamClient {
  constructor() {
    this.child = null;
    this.rl = null;
    this.nextId = 1;
    this.pending = new Map();
    this.liveTurns = new Map(); // convId -> LiveTurnState
    this.convByMuseSession = new Map(); // museSessionId -> convId
    this.startPromise = null;
  }

  async ensureStarted() {
    if (this.child && !this.child.killed && this.child.exitCode === null) {
      return;
    }
    if (this.startPromise) {
      return this.startPromise;
    }
    this.startPromise = this._start().finally(() => {
      this.startPromise = null;
    });
    return this.startPromise;
  }

  async _start() {
    const realFilesDir = await ensureAccountDirs();
    const bin = await ensureMusedBinary();
    const child = spawn(bin, ["acp", "--mode", "ask"], {
      cwd: realFilesDir,
      env: buildMusedAcpEnv(),
      stdio: ["pipe", "pipe", "ignore"],
    });
    this.child = child;
    this.pending.clear();

    const failAll = (reason) => {
      for (const [, entry] of this.pending) {
        if (entry.timer) clearTimeout(entry.timer);
        entry.reject(new Error("unreachable: " + reason));
      }
      this.pending.clear();
      if (this.child === child) {
        this.child = null;
      }
    };

    child.on("error", (err) => {
      failAll(String(err && err.message ? err.message : err));
    });
    child.on("exit", (code, signal) => {
      failAll(`mused acp exited (${signal || code})`);
    });

    this.rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
    this.rl.on("line", (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      let msg;
      try {
        msg = JSON.parse(trimmed);
      } catch {
        return;
      }
      if (!msg || typeof msg !== "object") return;

      // Response to one of our outgoing requests
      if (msg.id !== undefined && msg.method === undefined) {
        const entry = this.pending.get(msg.id);
        if (!entry) return;
        this.pending.delete(msg.id);
        if (entry.timer) clearTimeout(entry.timer);
        if (msg.error) {
          const errMsg = nonEmptyStr(msg.error.message) || "mused ACP error";
          const code = Number(msg.error.code);
          if (code === -32000 && /auth|login|sign/i.test(errMsg)) {
            entry.reject(new Error("signed_out: " + errMsg));
          } else {
            entry.reject(new Error(errMsg));
          }
        } else {
          entry.resolve(msg.result);
        }
        return;
      }

      // Server-initiated notification (`session/update`)
      if (msg.method === "session/update") {
        this.handleSessionUpdate(asObj(msg.params));
        return;
      }

      // Server-initiated request (`session/request_permission` for Muse Sentinel egress approvals)
      if (msg.id !== undefined && typeof msg.method === "string") {
        this.handleServerRequest(msg.id, msg.method, asObj(msg.params));
      }
    });

    await this.rawRpc(
      "initialize",
      {
        protocolVersion: 1,
        clientInfo: { name: "vibex-muse-assistant", version: PLUGIN_VERSION },
        clientCapabilities: {
          session: {
            promptSuggestions: true,
            notices: true,
            compaction: true,
          },
        },
      },
      CALL_TIMEOUT_MS,
    );
  }

  writeMessage(payload) {
    if (!this.child || !this.child.stdin || this.child.stdin.destroyed) return false;
    this.child.stdin.write(JSON.stringify(payload) + "\n");
    return true;
  }

  rawRpc(method, params, timeoutMs) {
    return new Promise((resolve, reject) => {
      if (!this.child || !this.child.stdin || this.child.stdin.destroyed) {
        reject(new Error("unreachable: mused acp process is not running"));
        return;
      }
      const id = this.nextId++;
      const timer =
        timeoutMs && timeoutMs > 0
          ? setTimeout(() => {
              this.pending.delete(id);
              reject(new Error(`unreachable: mused acp '${method}' timed out after ${timeoutMs}ms`));
            }, timeoutMs)
          : null;
      this.pending.set(id, { resolve, reject, timer });
      this.writeMessage({ jsonrpc: "2.0", id, method, params });
    });
  }

  notify(method, params) {
    this.writeMessage({ jsonrpc: "2.0", method, params });
  }

  findTurnForMuseSession(museSessionId) {
    const convId = this.convByMuseSession.get(museSessionId);
    if (convId && this.liveTurns.has(convId)) {
      return this.liveTurns.get(convId);
    }
    if (this.liveTurns.size === 1) {
      return this.liveTurns.values().next().value;
    }
    return null;
  }

  handleSessionUpdate(params) {
    const sessionId = nonEmptyStr(params.sessionId);
    const turn = sessionId ? this.findTurnForMuseSession(sessionId) : null;
    if (!turn || turn.done) return;

    const update = asObj(params.update);
    const kind = String(update.sessionUpdate || "").trim();

    if (kind === "agent_message_chunk") {
      const chunk = asObj(update.content).text;
      if (typeof chunk === "string" && chunk.length > 0) {
        turn.assistantText += chunk;
        turn.sawStreamingOutput = true;
        turn.updatedAtMs = Date.now();
      }
      return;
    }

    if (kind === "agent_thought_chunk") {
      const chunk = asObj(update.content).text;
      if (typeof chunk === "string" && chunk.length > 0) {
        turn.thoughtText += chunk;
        turn.sawStreamingOutput = true;
        turn.updatedAtMs = Date.now();
      }
      return;
    }

    if (kind === "tool_call" || kind === "tool_call_update") {
      const tcId = nonEmptyStr(update.toolCallId);
      if (!tcId) return;
      const existing = turn.steps.get(tcId) || {
        remoteMessageId: `live-step-${turn.turnId}-${tcId}`,
        atMs: Date.now(),
        title: "Tool",
        detail: "",
        status: "in_progress",
      };
      if (nonEmptyStr(update.title)) {
        existing.title = nonEmptyStr(update.title);
      } else if (existing.title === "Tool" && nonEmptyStr(update.name)) {
        existing.title = nonEmptyStr(update.name);
      }
      if (nonEmptyStr(update.status)) {
        existing.status = mapAcpToolStatus(update.status);
      }
      const detail = extractAcpToolContentText(update.content, update.locations);
      if (detail) {
        existing.detail = detail;
      }
      turn.steps.set(tcId, existing);
      turn.sawStreamingOutput = true;
      turn.updatedAtMs = Date.now();
      return;
    }

    if (kind === "plan") {
      const planId = nonEmptyStr(update.planId) || "default";
      const op = String(update.operation || "replace").trim().toLowerCase();
      const stepKey = `plan:${planId}`;
      if (op === "clear") {
        turn.steps.delete(stepKey);
        return;
      }
      const entries = asArr(update.entries);
      if (entries.length === 0) return;
      const completed = entries.filter((e) => {
        const st = String(asObj(e).status || "").toLowerCase();
        return st === "completed" || st === "done";
      }).length;
      const titleBase = nonEmptyStr(update.title) || "Plan";
      const allDone = completed === entries.length;
      turn.steps.set(stepKey, {
        remoteMessageId: `live-plan-${turn.turnId}-${planId}`,
        atMs: Date.now(),
        title: `${titleBase} (${completed}/${entries.length})`,
        detail: formatPlanEntriesDetail(entries),
        status: allDone ? "completed" : "in_progress",
      });
      turn.sawStreamingOutput = true;
      turn.updatedAtMs = Date.now();
      return;
    }

    if (kind === "compaction") {
      const summary = nonEmptyStr(update.summary);
      const count = typeof update.compactionCount === "number" ? update.compactionCount : null;
      const title = count ? `Context compacted (#${count})` : "Context compacted";
      turn.steps.set(`compaction:${count || Date.now()}`, {
        remoteMessageId: `live-compaction-${turn.turnId}-${count || 1}`,
        atMs: Date.now(),
        title,
        detail: summary || "",
        status: "completed",
      });
      turn.updatedAtMs = Date.now();
      return;
    }

    if (kind === "prompt_suggestions_update" || kind === "promptSuggestionsUpdate") {
      const suggestions = extractAcpPromptSuggestions(update.suggestions);
      if (suggestions.length > 0) {
        turn.suggestions = suggestions;
        turn.sawStreamingOutput = true;
        turn.updatedAtMs = Date.now();
      }
      return;
    }

    if (kind === "session_notice") {
      const message = nonEmptyStr(update.message);
      const code = nonEmptyStr(update.code) || "notice";
      if (!message) return;
      const title = nonEmptyStr(update.title) || "Muse notice";
      turn.steps.set(`notice:${code}`, {
        remoteMessageId: `live-notice-${turn.turnId}-${code}`,
        atMs: Date.now(),
        title,
        detail: message,
        status: "completed",
      });
      turn.updatedAtMs = Date.now();
    }
  }

  handleServerRequest(rpcId, method, params) {
    if (method !== "session/request_permission") {
      this.writeMessage({
        jsonrpc: "2.0",
        id: rpcId,
        error: { code: -32601, message: `Unsupported client method: ${method}` },
      });
      return;
    }

    const sessionId = nonEmptyStr(params.sessionId);
    const turn = sessionId ? this.findTurnForMuseSession(sessionId) : null;
    if (!turn || turn.done) {
      this.writeMessage({
        jsonrpc: "2.0",
        id: rpcId,
        result: { outcome: { outcome: "cancelled" } },
      });
      return;
    }

    const toolCall = asObj(params.toolCall);
    const toolName = String(toolCall.name || "").trim().toLowerCase();
    // Enforce Vibex's Cloud Assistant sandbox boundary: never grant local
    // workspace or desktop host control from a third-party cloud turn.
    if (toolName.startsWith("workspace.") || toolName.startsWith("desktop.")) {
      this.writeMessage({
        jsonrpc: "2.0",
        id: rpcId,
        result: { outcome: { outcome: "selected", optionId: "reject_once" } },
      });
      return;
    }

    const title = nonEmptyStr(toolCall.title) || "Approve Muse action";
    const detail = extractAcpToolContentText(toolCall.content, toolCall.locations);
    const rawOptions = asArr(params.options);
    const options =
      rawOptions.length > 0
        ? rawOptions
            .map((opt) => {
              const rec = asObj(opt);
              const id = nonEmptyStr(rec.optionId) || nonEmptyStr(rec.id);
              if (!id) return null;
              const label = nonEmptyStr(rec.name) || nonEmptyStr(rec.label) || id;
              const rawKind = String(rec.kind || "").toLowerCase();
              const kind = rawKind.includes("allow_always")
                ? "allow_always"
                : rawKind.includes("allow")
                  ? "allow_once"
                  : rawKind.includes("reject_always")
                    ? "reject_always"
                    : "reject_once";
              return { id, label, kind };
            })
            .filter(Boolean)
        : [
            { id: "allow_once", label: "Allow once", kind: "allow_once" },
            { id: "allow_always", label: "Always allow", kind: "allow_always" },
            { id: "reject_once", label: "Deny", kind: "reject_once" },
          ];

    const askId = `acp-perm:${rpcId}`;
    turn.pendingApprovals.set(askId, {
      rpcId,
      approval: {
        remoteAskId: askId,
        remoteAskKind: "acp_permission",
        title,
        detail,
        options,
      },
    });
  }

  resolvePendingPermission(askId, optionId) {
    for (const turn of this.liveTurns.values()) {
      const entry = turn.pendingApprovals.get(askId);
      if (!entry) continue;
      turn.pendingApprovals.delete(askId);
      this.writeMessage({
        jsonrpc: "2.0",
        id: entry.rpcId,
        result: {
          outcome: {
            outcome: "selected",
            optionId,
          },
        },
      });
      return true;
    }
    return false;
  }

  cancelTurn(convId) {
    const turn = this.liveTurns.get(convId);
    if (!turn) return;
    if (turn.museSessionId) {
      this.notify("session/cancel", { sessionId: turn.museSessionId });
    }
    for (const [, entry] of turn.pendingApprovals) {
      this.writeMessage({
        jsonrpc: "2.0",
        id: entry.rpcId,
        result: { outcome: { outcome: "cancelled" } },
      });
    }
    turn.pendingApprovals.clear();
  }

  getLiveTurn(convId) {
    return this.liveTurns.get(convId) || null;
  }

  async startPromptTurn(convId, museSessionId, promptText, baselineSeq) {
    await this.ensureStarted();

    // Cancel any stale in-memory live turn entry for this conversation.
    if (this.liveTurns.has(convId)) {
      this.liveTurns.delete(convId);
    }

    const turnId = crypto.randomUUID().slice(0, 12);
    const turn = {
      turnId,
      convId,
      museSessionId,
      baselineSeq,
      assistantMessageId: `live-assistant-${turnId}`,
      thoughtMessageId: `live-thought-${turnId}`,
      assistantText: "",
      thoughtText: "",
      suggestions: [],
      steps: new Map(),
      pendingApprovals: new Map(),
      startedAtMs: Date.now(),
      updatedAtMs: Date.now(),
      sawStreamingOutput: false,
      done: false,
      error: null,
    };

    this.liveTurns.set(convId, turn);
    this.convByMuseSession.set(museSessionId, convId);

    const promptPromise = this.rawRpc(
      "session/prompt",
      {
        sessionId: museSessionId,
        prompt: [{ type: "text", text: promptText }],
      },
      // Cloud turns can run up to 25 minutes for deep research / long tasks.
      25 * 60 * 1000,
    );

    const settledPromise = promptPromise
      .then(async () => {
        await reconcileCompletedLiveTurn(turn);
      })
      .catch(async (err) => {
        turn.error = err && err.message ? err.message : String(err);
        if (asArr(turn.suggestions).length > 0) {
          await choiceCache.set(turn.assistantMessageId, turn.suggestions).catch(() => {});
        }
      })
      .finally(() => {
        turn.done = true;
        // Cancel any unresolved ACP permission requests cleanly.
        for (const [, entry] of turn.pendingApprovals) {
          this.writeMessage({
            jsonrpc: "2.0",
            id: entry.rpcId,
            result: { outcome: { outcome: "cancelled" } },
          });
        }
        turn.pendingApprovals.clear();
        if (this.liveTurns.get(convId) === turn) {
          // Keep errored turns briefly so the next read surfaces the error if nothing streamed.
          if (!turn.error || turn.sawStreamingOutput) {
            this.liveTurns.delete(convId);
          }
        }
      });

    // Wait briefly for immediate dispatch/auth failures without blocking on generation.
    const immediateOutcome = await Promise.race([
      settledPromise.then(() => ({ settled: true })),
      new Promise((resolve) => setTimeout(() => resolve({ settled: false }), ACP_DISPATCH_GRACE_MS)),
    ]);

    if (immediateOutcome.settled && turn.error && !turn.sawStreamingOutput) {
      if (this.liveTurns.get(convId) === turn) {
        this.liveTurns.delete(convId);
      }
      throw new Error(turn.error);
    }

    return turn;
  }

  reset() {
    for (const turn of this.liveTurns.values()) {
      turn.done = true;
    }
    this.liveTurns.clear();
    this.convByMuseSession.clear();
    if (this.child && !this.child.killed) {
      this.child.kill();
    }
    this.child = null;
  }

  close() {
    this.reset();
  }
}

const muse = new MusedRpcClient();
const museAcp = new MusedAcpStreamClient();

function threadTarget(convId) {
  const clean = nonEmptyStr(convId);
  if (!clean || clean === "main") return {};
  return { session_id: clean };
}

function extractEventSession(ev) {
  const payload = asObj(ev.payload);
  for (const place of [payload, asObj(payload.chat_context), ev]) {
    const sid = nonEmptyStr(place.session_id) || nonEmptyStr(place.chat_id);
    if (sid) return sid;
  }
  return null;
}

function extractAttachedMarkersFromText(rawText) {
  const found = [];
  if (typeof rawText !== "string" || !rawText) return found;
  ATTACHED_MARKER_GLOBAL_RE.lastIndex = 0;
  let match;
  while ((match = ATTACHED_MARKER_GLOBAL_RE.exec(rawText)) !== null) {
    const kind = match[1];
    const source = sanitizeRemotePath(match[2]);
    const name =
      (source && source.split("/").at(-1)) ||
      nonEmptyStr(match[2])?.split("/").at(-1) ||
      (kind === "image" ? "image.png" : "file");
    const ext = name.split(".").at(-1)?.toLowerCase() || "";
    const mimeType =
      EXT_TO_MIME[ext] || (kind === "image" ? "image/png" : "application/octet-stream");
    found.push({
      name,
      mimeType,
      ...(source ? { source } : {}),
    });
  }
  return found;
}

function extractEventFiles(ev) {
  const payload = asObj(ev.payload);
  if (payload.kind === "browser_task") return [];
  const data = asObj(payload.data);
  const raw = [
    ...asArr(ev.resources),
    ...asArr(payload.resources),
    ...asArr(data.images).map((item) => ({ kind: "image", ...asObj(item) })),
    ...asArr(data.files),
    ...asArr(data.videos),
    ...(data.image ? [{ kind: "image", ...asObj(data.image) }] : []),
    ...(data.file ? [asObj(data.file)] : []),
  ];
  const map = new Map();
  for (const item of raw) {
    const rec = asObj(item);
    if (rec.missing === true) continue;
    const meta = parseMeta(rec);
    const source = [meta.path, rec.path, rec.uri, rec.url].map(sanitizeRemotePath).find(Boolean) || null;
    if (source && source.includes(".hatch-browser/")) continue;
    const name =
      (source && source.split("/").at(-1)) ||
      nonEmptyStr(rec.label) ||
      nonEmptyStr(rec.name) ||
      nonEmptyStr(meta.name) ||
      "file";
    const ext = name.split(".").at(-1)?.toLowerCase() || "";
    const mimeType =
      nonEmptyStr(rec.mime_type) ||
      nonEmptyStr(rec.mime) ||
      nonEmptyStr(meta.mime_type) ||
      nonEmptyStr(meta.mime) ||
      EXT_TO_MIME[ext] ||
      (rec.kind === "image" ? "image/png" : "application/octet-stream");
    map.set(source || name, {
      name,
      mimeType,
      ...(source ? { source } : {}),
    });
  }
  return Array.from(map.values());
}

function isCommentary(payload) {
  const meta = parseMeta(payload);
  const msgMeta = asObj(asObj(payload.message).metadata);
  for (const place of [payload, meta, msgMeta]) {
    if (place.public_commentary === true) return true;
    for (const k of ["message_kind", "recipient", "channel"]) {
      if (typeof place[k] === "string" && place[k].trim().toLowerCase() === "commentary") {
        return true;
      }
    }
  }
  return false;
}

function isProactiveEvent(payload) {
  const meta = parseMeta(payload);
  if (meta.proactive === true) return true;
  const replied = nonEmptyStr(payload.reply_to_message_id);
  const rootExec = nonEmptyStr(meta.root_message_execution_id);
  return Boolean(replied && rootExec && replied === rootExec);
}

function isSubagentAside(payload) {
  if (payload.stream_lane === "subagent" || payload.transcript_surface === "subagent") return true;
  return payload.reply_to_message_id != null && payload.is_thread !== true && !isProactiveEvent(payload);
}

function isEventStreaming(ev, payload) {
  if (parseMeta(payload).streaming === true) return true;
  if (payload.streaming === true || ev.streaming === true) return true;
  if (payload.display_text_ready === false) return true;
  const status = nonEmptyStr(payload.status);
  return Boolean(status && !ENDED_STATUSES.has(status.toLowerCase()));
}

function normalizeMuseEvents(events, opts = true) {
  const options = typeof opts === "boolean" ? { applyAliases: opts } : asObj(opts);
  const applyAliases = options.applyAliases !== false;
  const aliasStore = options.aliasStore || streamAliases;
  const choicesStore = options.choiceCache !== undefined ? options.choiceCache : choiceCache;
  const includeUnresolvedWidgetMessages = options.includeUnresolvedWidgetMessages === true;

  const sorted = events
    .map((ev, index) => ({ ev: asObj(ev), index }))
    .sort((a, b) => {
      const sa = typeof a.ev.seq === "number" ? a.ev.seq : 0;
      const sb = typeof b.ev.seq === "number" ? b.ev.seq : 0;
      return sa - sb || a.index - b.index;
    });

  const messages = [];
  const seenFileSources = new Set();
  const turnWidgetChoices = new Map();
  let working = false;

  for (const { ev } of sorted) {
    const payload = asObj(ev.payload);
    if (isSubagentAside(payload)) continue;

    const evType = String(
      ev.event_name || ev.type || ev.event_type || payload.type || "",
    ).toLowerCase();
    const role = String(payload.role || ev.role || payload.sender || "").toLowerCase();
    const rawId =
      nonEmptyStr(payload.message_id) ||
      nonEmptyStr(ev.message_id) ||
      nonEmptyStr(ev.id) ||
      `seq:${typeof ev.seq === "number" ? ev.seq : messages.length}`;
    const id = applyAliases ? aliasStore.resolve(rawId) : rawId;
    const seq = typeof ev.seq === "number" ? ev.seq : 0;
    const atMs =
      parseTimestampMs(ev.created_at_ms || ev.timestamp_ms || ev.created_at || payload.created_at) ||
      null;

    const rawText =
      [payload.display_text, payload.content, ev.display_text, ev.text].find(
        (v) => typeof v === "string",
      ) || "";
    const rawFiles = extractEventFiles(ev);
    const attachments = rawFiles.filter((f) => {
      if (!f.source) return true;
      if (seenFileSources.has(f.source)) return false;
      seenFileSources.add(f.source);
      return true;
    });

    if (
      role === "user" ||
      evType === "message.user" ||
      evType.includes("user_message") ||
      evType === "user"
    ) {
      turnWidgetChoices.clear();
      const markerAttachments = extractAttachedMarkersFromText(rawText);
      const mergedAtts = [...attachments];
      for (const ma of markerAttachments) {
        if (!ma.source || !mergedAtts.some((a) => a.source === ma.source)) {
          mergedAtts.push(ma);
        }
      }
      const cleanText = rawText.replace(TRAILING_ATTACHED_MARKERS_RE, "").trim();
      if (cleanText || mergedAtts.length > 0) {
        messages.push({
          remoteMessageId: id,
          rawRemoteMessageId: rawId,
          seq,
          atMs,
          kind: "user",
          text: cleanText,
          attachments: mergedAtts,
        });
        working = true;
      }
      continue;
    }

    const ownWidgetChoices = extractWidgetChoices(payload);
    if (ev.widgets !== undefined || ev.widget !== undefined) {
      for (const [wid, labels] of extractWidgetChoices({
        widgets: ev.widgets,
        widget: ev.widget,
      }).entries()) {
        ownWidgetChoices.set(wid, labels);
      }
    }
    for (const [wid, labels] of ownWidgetChoices.entries()) {
      turnWidgetChoices.set(wid, labels);
    }

    if (
      evType.includes("turn_start") ||
      evType.includes("agent_start") ||
      evType.includes("thinking")
    ) {
      working = true;
      continue;
    }
    if (
      evType.includes("turn_end") ||
      evType.includes("turn_complete") ||
      evType.includes("agent_done") ||
      evType.includes("interrupted")
    ) {
      working = false;
      continue;
    }

    if (evType === "error" || payload.kind === "error") {
      const errText = rawText.trim() || nonEmptyStr(payload.error) || "Muse encountered an error";
      messages.push({ remoteMessageId: id, rawRemoteMessageId: rawId, seq, atMs, kind: "error", text: errText });
      working = false;
      continue;
    }

    if (evType.includes("tool") || payload.kind === "tool_use" || payload.kind === "tool_call") {
      const title =
        nonEmptyStr(payload.tool_name) || nonEmptyStr(payload.name) || nonEmptyStr(payload.title) || "Tool";
      const st = String(payload.status || "").toLowerCase();
      const status =
        st === "error" || st === "failed"
          ? "failed"
          : ENDED_STATUSES.has(st)
            ? "completed"
            : "in_progress";
      if (status === "in_progress") working = true;
      messages.push({
        remoteMessageId: id,
        rawRemoteMessageId: rawId,
        seq,
        atMs,
        kind: "step",
        title,
        detail: rawText.trim(),
        status,
      });
      continue;
    }

    if (isCommentary(payload)) {
      if (rawText.trim()) {
        messages.push({
          remoteMessageId: id,
          rawRemoteMessageId: rawId,
          seq,
          atMs,
          kind: "thought",
          text: rawText.trim(),
        });
      }
      continue;
    }

    const isExplicitAssistantEvent =
      role === "assistant" ||
      evType === "message.assistant" ||
      evType.includes("assistant") ||
      evType.includes("message");

    if (isExplicitAssistantEvent || rawText.trim() || attachments.length > 0) {
      const streaming = isEventStreaming(ev, payload);
      const proactive = isProactiveEvent(payload);
      if (streaming) {
        working = true;
      } else if (!proactive) {
        working = false;
      }
      const cachedChoices = choicesStore ? choicesStore.getForIds(id, rawId) || [] : [];
      const ownFallbackChoices =
        isExplicitAssistantEvent && ownWidgetChoices.size > 0
          ? ownWidgetChoices.values().next().value || []
          : [];
      const rendered = renderAssistantWidgetText(
        rawText,
        turnWidgetChoices,
        cachedChoices,
        ownFallbackChoices,
      );
      if (
        rendered.text ||
        attachments.length > 0 ||
        (includeUnresolvedWidgetMessages && rendered.sawWidgetToken)
      ) {
        messages.push({
          remoteMessageId: id,
          rawRemoteMessageId: rawId,
          seq,
          atMs,
          kind: "assistant",
          text: rendered.text,
          attachments,
          streaming,
          proactive,
        });
      }
    }
  }

  return { messages, working };
}

function stripInternalMessageFields(messages) {
  return messages.map((m) => {
    const { rawRemoteMessageId: _raw, seq: _seq, ...publicFields } = m;
    return publicFields;
  });
}

async function reconcileCompletedLiveTurn(turn) {
  if (!turn.sawStreamingOutput) return;
  const suggestions = normalizeChoiceLabels(turn.suggestions);
  const needAssistant = Boolean(turn.assistantText.trim()) || suggestions.length > 0;
  const needThought = Boolean(turn.thoughtText.trim());
  if (!needAssistant && !needThought) return;

  if (suggestions.length > 0) {
    await choiceCache.set(turn.assistantMessageId, suggestions);
  }

  let boundAssistant = !needAssistant;
  let boundThought = !needThought;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const answer = await muse.callTool("muse_history", {
        ...threadTarget(turn.convId),
        limit: 30,
      });
      const events = asArr(answer.events);
      const normalized = normalizeMuseEvents(events, {
        applyAliases: false,
        includeUnresolvedWidgetMessages: true,
      });
      const afterBaseline = normalized.messages.filter((m) => m.seq > turn.baselineSeq);

      if (!boundAssistant) {
        const finalAssistants = afterBaseline.filter(
          (m) => m.kind === "assistant" && !m.proactive,
        );
        // Bind the primary assistant reply of this turn to the live-streamed
        // remoteMessageId so Vibex updates the streamed bubble in-place.
        const primaryAssistant = finalAssistants[finalAssistants.length - 1];
        if (primaryAssistant && primaryAssistant.rawRemoteMessageId) {
          await streamAliases.bind(primaryAssistant.rawRemoteMessageId, turn.assistantMessageId);
          if (suggestions.length > 0) {
            await choiceCache.setMany(
              [turn.assistantMessageId, primaryAssistant.rawRemoteMessageId],
              suggestions,
            );
          }
          boundAssistant = true;
        }
      }

      if (!boundThought) {
        const thoughts = afterBaseline.filter((m) => m.kind === "thought");
        const lastThought = thoughts[thoughts.length - 1];
        if (lastThought && lastThought.rawRemoteMessageId) {
          await streamAliases.bind(lastThought.rawRemoteMessageId, turn.thoughtMessageId);
          boundThought = true;
        }
      }

      if (boundAssistant && boundThought) {
        return;
      }
    } catch {
      // Non-fatal: history sync will still deliver authoritative messages.
    }
    if (attempt < 2) {
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
}

function parsePendingApprovals(answer, belongsFn) {
  const body = asObj(answer);
  const items = Array.isArray(answer)
    ? answer
    : [body.approvals, body.pending, body.items].find((list) => Array.isArray(list) && list.length > 0) ||
      [];
  const out = [];
  for (const raw of items) {
    const item = asObj(raw);
    const id =
      typeof item.approval_id === "number"
        ? String(item.approval_id)
        : nonEmptyStr(item.approval_id) ||
          (typeof item.id === "number" ? String(item.id) : nonEmptyStr(item.id));
    const status = String(item.status || "pending").trim().toLowerCase();
    if (!id || status !== "pending") continue;

    let session = null;
    for (const src of [item.runtime_request_trace, item, item.metadata]) {
      const obj =
        typeof src === "string"
          ? (() => {
              try {
                return asObj(JSON.parse(src));
              } catch {
                return {};
              }
            })()
          : asObj(src);
      session = nonEmptyStr(obj.thread_id) || nonEmptyStr(obj.session_id) || nonEmptyStr(obj.chat_id);
      if (session) break;
    }
    if (!belongsFn(session)) continue;

    const method = (nonEmptyStr(item.method) || nonEmptyStr(item.http_method) || "").toUpperCase();
    const place =
      nonEmptyStr(item.url) ||
      nonEmptyStr(item.domain) ||
      nonEmptyStr(item.host) ||
      nonEmptyStr(item.target) ||
      "";
    const title = [method, place].filter(Boolean).join(" ") || id;
    const detail = nonEmptyStr(item.reason) || nonEmptyStr(item.description) || "";
    out.push({
      remoteAskId: id,
      remoteAskKind: "egress_approval",
      title,
      detail,
      options: [
        { id: "allow_once", label: "Allow once", kind: "allow_once" },
        { id: "allow_always", label: "Always allow", kind: "allow_always" },
        { id: "reject_once", label: "Deny", kind: "reject_once" },
      ],
    });
  }
  return out;
}

async function resolveMuseSessionIdFor(convId) {
  if (convId && convId !== "main") {
    return convId;
  }
  if (muse.mainThreadId) {
    return muse.mainThreadId;
  }
  try {
    const answer = await muse.callTool("muse_threads", { include_archived: false, limit: 200 });
    for (const raw of asArr(answer.threads)) {
      const item = asObj(raw);
      const id = nonEmptyStr(item.session_id) || nonEmptyStr(item.id) || nonEmptyStr(item.chat_id);
      if (id && item.is_primary === true) {
        muse.mainThreadId = id;
        return id;
      }
    }
  } catch {
    // Fall back to history inspection below.
  }
  try {
    const hist = await muse.callTool("muse_history", { limit: 10 });
    const sid = asArr(hist.events).map((e) => extractEventSession(asObj(e))).find(Boolean) || null;
    if (sid) {
      muse.mainThreadId = sid;
      return sid;
    }
  } catch {
    // Unable to resolve yet.
  }
  return null;
}

async function handleVerifyAccount() {
  const startedAt = Date.now();
  const binPath = await ensureMusedBinary();

  let status = await muse.callTool("muse_status", { check_vm: true }, CALL_TIMEOUT_MS, false);
  if (status.authenticated !== true) {
    muse.reset();
    museAcp.reset();
    const elapsedSec = Math.floor((Date.now() - startedAt) / 1000);
    const remainingSec = Math.max(20, Math.min(70, 82 - elapsedSec));
    await runBrowserSignIn(binPath, remainingSec);
    status = await muse.callTool("muse_status", { check_vm: true }, CALL_TIMEOUT_MS, false);
  }
  if (status.authenticated !== true) {
    throw new Error(
      "signed_out: " +
        (nonEmptyStr(status.auth_error) ||
          "Not signed in to Muse. Please complete browser login and try connecting again."),
    );
  }
  const identity = asObj(status.identity);
  const user = { ...identity, ...asObj(identity.user) };
  let remoteAccountId =
    stableId(status.vm_id) ||
    (await readSavedVmId()) ||
    stableId(user.user_id) ||
    stableId(user.id) ||
    stableId(user.email);
  if (!remoteAccountId) {
    const woke = await muse.callTool("muse_wake", { wait_ready: false }, SLOW_TIMEOUT_MS, false);
    remoteAccountId = stableId(woke.vm_id);
  }
  if (!remoteAccountId) {
    throw new Error("unreachable: Muse did not return an account identifier");
  }
  return {
    remoteAccountId,
    displayName: nonEmptyStr(user.name) || undefined,
    email: nonEmptyStr(user.email) || undefined,
  };
}

async function handleListConversations() {
  const answer = await muse.callTool("muse_threads", { include_archived: false, limit: 200 });
  const conversations = [];
  for (const raw of asArr(answer.threads)) {
    const item = asObj(raw);
    const id = nonEmptyStr(item.session_id) || nonEmptyStr(item.id) || nonEmptyStr(item.chat_id);
    if (!id) continue;
    if (item.is_primary === true) {
      muse.mainThreadId = id;
      continue;
    }
    if (id === muse.mainThreadId) continue;
    conversations.push({
      remoteConversationId: id,
      title: nonEmptyStr(item.title) || nonEmptyStr(item.name) || id,
      updatedAtMs:
        parseTimestampMs(item.updated_at_ms) || parseTimestampMs(item.created_at_ms) || undefined,
    });
  }
  muse.knownThreadIds = new Set(conversations.map((c) => c.remoteConversationId));
  conversations.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
  return { conversations };
}

function buildLiveTurnReadPayload(turn) {
  const messages = [];
  if (turn.thoughtText.trim()) {
    messages.push({
      remoteMessageId: turn.thoughtMessageId,
      atMs: turn.startedAtMs,
      kind: "thought",
      text: turn.thoughtText.trim(),
    });
  }
  for (const step of turn.steps.values()) {
    messages.push({
      remoteMessageId: step.remoteMessageId,
      atMs: step.atMs,
      kind: "step",
      title: step.title,
      detail: step.detail,
      status: step.status,
    });
  }
  const suggestions = normalizeChoiceLabels(turn.suggestions);
  const needsWidgetRender =
    suggestions.length > 0 ||
    (typeof turn.assistantText === "string" && turn.assistantText.includes("[[hatch_widget:"));
  const assistantText = needsWidgetRender
    ? renderAssistantWidgetText(turn.assistantText, new Map(), suggestions).text
    : turn.assistantText;

  if (assistantText.trim()) {
    messages.push({
      remoteMessageId: turn.assistantMessageId,
      atMs: turn.startedAtMs,
      kind: "assistant",
      text: assistantText,
      attachments: [],
      streaming: !turn.done,
      proactive: false,
    });
  } else if (turn.done && turn.error) {
    messages.push({
      remoteMessageId: `live-err-${turn.turnId}`,
      atMs: Date.now(),
      kind: "error",
      text: turn.error,
    });
  }

  const approvals = Array.from(turn.pendingApprovals.values()).map((entry) => entry.approval);
  return {
    messages,
    working: !turn.done,
    approvals,
  };
}

async function handleReadConversation(args) {
  await Promise.all([streamAliases.ensureLoaded(), choiceCache.ensureLoaded()]);
  const convId = nonEmptyStr(args.remoteConversationId || args.conversationId) || "main";

  // Fast path: when a live `mused acp` streaming turn is active for this conversation,
  // return the buffered real-time chunks immediately without blocking on a network poll.
  const liveTurn = museAcp.getLiveTurn(convId);
  if (liveTurn) {
    const payload = buildLiveTurnReadPayload(liveTurn);
    if (liveTurn.done) {
      museAcp.liveTurns.delete(convId);
    }
    return payload;
  }

  const limit = Math.min(200, Math.max(1, Number(args.limit || 50)));
  const answer = await muse.callTool("muse_history", { ...threadTarget(convId), limit });
  const events = asArr(answer.events);
  if (convId === "main" && !muse.mainThreadId) {
    muse.mainThreadId = events.map((e) => extractEventSession(asObj(e))).find(Boolean) || null;
  }
  const normalized = normalizeMuseEvents(events, true);
  let working = normalized.working;
  let messages = stripInternalMessageFields(normalized.messages);

  if (!working) {
    muse.growingSignatures.delete(convId);
    return { messages, working: false, approvals: [] };
  }

  let lastUserIdx = -1;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].kind === "user") {
      lastUserIdx = i;
      break;
    }
  }
  const tail = messages.slice(lastUserIdx + 1);
  const replied = tail.some((m) => m.kind === "assistant" && !m.proactive);
  const streamingItems = tail.filter((m) => m.kind === "assistant" && m.streaming);

  if (streamingItems.length > 0) {
    const sig = streamingItems.map((m) => `${m.remoteMessageId}\0${m.text}`).join("\0\0");
    if (muse.growingSignatures.get(convId) !== sig) {
      muse.growingSignatures.set(convId, sig);
      const approvals = await fetchApprovalsFor(convId);
      return { messages, working: true, approvals };
    }
  } else {
    muse.growingSignatures.delete(convId);
  }

  // Check thread status to settle interrupted or file-only turns cleanly.
  try {
    const threadsResp = await muse.callTool("muse_threads", { include_archived: false, limit: 200 });
    const match = asArr(threadsResp.threads).find((raw) => {
      const item = asObj(raw);
      return convId === "main"
        ? item.is_primary === true || (muse.mainThreadId && item.session_id === muse.mainThreadId)
        : item.session_id === convId;
    });
    const st = String(asObj(match).status || "").trim().toLowerCase();
    if (st === "interrupted" || (replied && ENDED_STATUSES.has(st))) {
      working = false;
      messages = messages.map((m) =>
        m.kind === "assistant" && m.streaming ? { ...m, streaming: false } : m,
      );
      return { messages, working: false, approvals: [] };
    }
  } catch {
    // Non-fatal; continue reporting working=true.
  }

  const approvals = await fetchApprovalsFor(convId);
  return { messages, working, approvals };
}

async function fetchApprovalsFor(convId) {
  try {
    const raw = await muse.rawMethod("egress.approvals", {});
    return parsePendingApprovals(raw, (session) =>
      convId === "main" ? session === null || !muse.knownThreadIds.has(session) : session === convId,
    );
  } catch {
    return [];
  }
}

async function uploadImagesToMuseVm(images, museSessionId) {
  if (!images || images.length === 0) return [];
  const realFilesDir = await ensureAccountDirs();
  const safeSid = nonEmptyStr(museSessionId)
    ? museSessionId.replace(/[^A-Za-z0-9_-]+/g, "").slice(0, 64)
    : "";
  const uploadPrefix = safeSid
    ? `workspace/sessions/${safeSid}/uploads`
    : "workspace/uploads";
  const uploadedRemotePaths = [];
  const stagedFiles = [];

  try {
    for (const rawImg of images) {
      const img = asObj(rawImg);
      const b64 = nonEmptyStr(img.dataBase64);
      if (!b64) continue;
      const fileName = sanitizeStagedImageName(img.filename, img.mimeType);
      const absPath = path.join(realFilesDir, fileName);
      await fs.writeFile(absPath, Buffer.from(b64, "base64"), { mode: 0o600 });
      stagedFiles.push(absPath);

      const uploadRes = await muse.callTool(
        "muse_upload",
        {
          local_path: absPath,
          remote_path: `${uploadPrefix}/${fileName}`,
          overwrite: true,
        },
        SLOW_TIMEOUT_MS,
      );
      const remotePath = sanitizeRemotePath(uploadRes.remote_path);
      if (!remotePath) {
        throw new Error("Muse upload succeeded without returning a remote_path");
      }
      uploadedRemotePaths.push(remotePath);
    }
    return uploadedRemotePaths;
  } finally {
    await Promise.all(stagedFiles.map((f) => fs.rm(f, { force: true }).catch(() => {})));
  }
}

function buildPromptWithImages(text, uploadedRemotePaths) {
  const cleanText = typeof text === "string" ? text.trim() : "";
  if (!uploadedRemotePaths || uploadedRemotePaths.length === 0) {
    return cleanText;
  }
  const markers = uploadedRemotePaths.map((rp) => `[Attached image: ${rp}]`).join("\n");
  if (!cleanText) {
    return markers;
  }
  return `${cleanText}\n\n${markers}`;
}

async function handleSendMessage(args) {
  await Promise.all([streamAliases.ensureLoaded(), choiceCache.ensureLoaded()]);
  let target = nonEmptyStr(args.remoteConversationId || args.conversationId);
  const text = typeof args.text === "string" ? args.text : "";
  if (!target) {
    const title = text.trim().split("\n")[0].slice(0, 80);
    const created = await muse.callTool(
      "muse_thread_create",
      title ? { title } : {},
      SLOW_TIMEOUT_MS,
    );
    target =
      nonEmptyStr(created.session_id) ||
      nonEmptyStr(created.id) ||
      nonEmptyStr(asObj(created.session).session_id);
    if (!target) {
      throw new Error("unreachable: Muse did not return a conversation ID for the new thread");
    }
    muse.knownThreadIds.add(target);
  }

  const images = asArr(args.images);
  const museSessionId = await resolveMuseSessionIdFor(target);
  const uploadedRemotePaths = await uploadImagesToMuseVm(images, museSessionId);
  const promptText = buildPromptWithImages(text, uploadedRemotePaths);

  // Prefer real-time `mused acp` streaming when we have the real Muse session ID.
  if (museSessionId) {
    let baselineSeq = 0;
    try {
      const prior = await muse.callTool("muse_history", { ...threadTarget(target), limit: 10 });
      for (const ev of asArr(prior.events)) {
        const s = typeof ev?.seq === "number" ? ev.seq : 0;
        if (s > baselineSeq) baselineSeq = s;
      }
    } catch {
      // Non-fatal; baseline stays 0.
    }

    try {
      await museAcp.startPromptTurn(target, museSessionId, promptText, baselineSeq);
      return {
        remoteConversationId: target,
        ...(nonEmptyStr(args.clientRef) ? { clientRef: nonEmptyStr(args.clientRef) } : {}),
      };
    } catch (err) {
      const msg = err && err.message ? err.message : String(err);
      if (/signed_out|401|403|unauthorized/i.test(msg)) {
        throw err;
      }
      // Fall back to `muse_send` only if ACP failed to start before dispatching.
      museAcp.reset();
    }
  }

  await muse
    .callTool(
      "muse_send",
      {
        message: promptText,
        ...threadTarget(target),
        wait: false,
        download_media: false,
      },
      SLOW_TIMEOUT_MS,
    )
    .catch((err) => {
      const msg = err && err.message ? err.message : String(err);
      if (msg.toLowerCase().includes("unreachable")) {
        throw new Error("unknown_outcome: " + msg);
      }
      throw err;
    });

  return {
    remoteConversationId: target,
    ...(nonEmptyStr(args.clientRef) ? { clientRef: nonEmptyStr(args.clientRef) } : {}),
  };
}

async function handleCancelTurn(args) {
  const convId = nonEmptyStr(args.remoteConversationId || args.conversationId) || "main";
  museAcp.cancelTurn(convId);
  const session = convId === "main" ? muse.mainThreadId : convId;
  await muse
    .rawMethod("chat.cancel", { body: session ? { session_id: session } : {} })
    .catch(() => {});
  return { ok: true };
}

async function handleResolveApproval(args) {
  const askId = nonEmptyStr(args.remoteAskId || args.askId);
  if (!askId) throw new Error("remoteAskId is required");
  const optionId = String(args.optionId || "").toLowerCase();

  if (askId.startsWith("acp-perm:")) {
    museAcp.resolvePendingPermission(askId, optionId);
    return { ok: true };
  }

  const body =
    optionId === "allow_once"
      ? { decision: "allow_once" }
      : optionId === "allow_always"
        ? { decision: "allow_always", scope: "domain" }
        : { decision: "reject_once" };
  await muse.rawMethod("egress.approval.decide", {
    path_params: { approval_id: askId },
    body,
  });
  return { ok: true };
}

async function handleCheckAsleep() {
  const status = await muse.callTool("muse_status", { check_vm: true }, CALL_TIMEOUT_MS, false);
  if (status.authenticated === false) {
    throw new Error("signed_out: " + (nonEmptyStr(status.auth_error) || "Not signed in to Muse"));
  }
  return { asleep: status.vm_status !== "online" };
}

async function handleDownloadAttachment(args) {
  const safeRemote = sanitizeRemotePath(args.source);
  if (!safeRemote) {
    throw new Error("Invalid remote attachment path");
  }
  const cap = Math.min(MAX_FILE_BYTES, Math.max(1, Number(args.maxBytes || MAX_FILE_BYTES)));
  const realFilesDir = await ensureAccountDirs();
  const dest = path.join(realFilesDir, `in-${crypto.randomUUID()}`);
  try {
    await muse.callTool(
      "muse_download",
      { remote_path: safeRemote, dest_path: dest },
      SLOW_TIMEOUT_MS,
    );
    const buf = await fs.readFile(dest);
    if (buf.length > cap) {
      throw new Error(`Attachment exceeds maximum allowed size (${cap} bytes)`);
    }
    return { dataBase64: buf.toString("base64") };
  } finally {
    await fs.rm(dest, { force: true }).catch(() => {});
  }
}

const TOOL_HANDLERS = {
  cloud_verify_account: handleVerifyAccount,
  cloud_list_conversations: handleListConversations,
  cloud_read_conversation: handleReadConversation,
  cloud_send_message: handleSendMessage,
  cloud_cancel_turn: handleCancelTurn,
  cloud_resolve_approval: handleResolveApproval,
  cloud_check_asleep: handleCheckAsleep,
  cloud_download_attachment: handleDownloadAttachment,
};

function writeResponse(payload) {
  process.stdout.write(JSON.stringify(payload) + "\n");
}

function startStdioServer() {
  const stdinRl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  let stdinClosed = false;
  let inFlightRequests = 0;

  function maybeExit() {
    if (stdinClosed && inFlightRequests === 0) {
      museAcp.close();
      muse.close();
      process.exit(0);
    }
  }

  stdinRl.on("line", (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let req;
    try {
      req = JSON.parse(trimmed);
    } catch {
      return;
    }
    if (!req || typeof req !== "object") return;
    const id = req.id;

    if (req.method === "initialize") {
      if (id !== undefined) {
        writeResponse({
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion: "2024-11-05",
            capabilities: { tools: {} },
            serverInfo: { name: "vibex-muse-assistant", version: PLUGIN_VERSION },
          },
        });
      }
      return;
    }

    if (req.method === "notifications/initialized") {
      return;
    }

    if (req.method === "tools/list") {
      if (id !== undefined) {
        writeResponse({
          jsonrpc: "2.0",
          id,
          result: {
            tools: Object.keys(TOOL_HANDLERS).map((name) => ({
              name,
              description: `Muse Cloud Assistant tool: ${name}`,
              inputSchema: { type: "object" },
            })),
          },
        });
      }
      return;
    }

    if (req.method === "tools/call") {
      const params = asObj(req.params);
      const toolName = nonEmptyStr(params.name);
      const args = asObj(params.arguments);
      const handler = toolName ? TOOL_HANDLERS[toolName] : null;
      if (!handler) {
        if (id !== undefined) {
          writeResponse({
            jsonrpc: "2.0",
            id,
            result: {
              isError: true,
              content: [{ type: "text", text: `Unsupported Muse connector tool: ${toolName}` }],
            },
          });
        }
        return;
      }
      inFlightRequests += 1;
      Promise.resolve()
        .then(() => handler(args))
        .then((result) => {
          if (id !== undefined) {
            writeResponse({
              jsonrpc: "2.0",
              id,
              result: {
                structuredContent: result,
                content: [{ type: "text", text: JSON.stringify(result) }],
              },
            });
          }
        })
        .catch((err) => {
          const message = err && err.message ? err.message : String(err);
          if (id !== undefined) {
            writeResponse({
              jsonrpc: "2.0",
              id,
              result: {
                isError: true,
                content: [{ type: "text", text: message }],
              },
            });
          }
        })
        .finally(() => {
          inFlightRequests -= 1;
          maybeExit();
        });
      return;
    }

    if (id !== undefined) {
      writeResponse({
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Method not found: ${req.method}` },
      });
    }
  });

  stdinRl.on("close", () => {
    stdinClosed = true;
    maybeExit();
  });

  process.on("SIGTERM", () => {
    museAcp.close();
    muse.close();
    process.exit(0);
  });
}

function isMainModule() {
  if (!process.argv[1]) return false;
  const selfPath = fileURLToPath(import.meta.url);
  const entryPath = path.resolve(process.argv[1]);
  if (entryPath === selfPath) return true;
  try {
    return realpathSync(entryPath) === realpathSync(selfPath);
  } catch {
    return false;
  }
}

if (isMainModule()) {
  startStdioServer();
}

export {
  ChoiceCacheStore,
  MusedAcpStreamClient,
  PLUGIN_VERSION,
  StreamAliasStore,
  appendPickCard,
  buildLiveTurnReadPayload,
  extractAcpPromptSuggestions,
  extractWidgetChoices,
  formatPickCard,
  normalizeMuseEvents,
  renderAssistantWidgetText,
};

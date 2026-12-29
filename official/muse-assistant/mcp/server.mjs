#!/usr/bin/env node
/**
 * Official Vibex Muse Cloud Assistant stdio MCP bridge (Node.js 22+, zero dependencies).
 *
 * Bridges Vibex's provider-neutral Cloud Assistant tool contract onto a local
 * `mused mcp --enable-raw` subprocess running inside Vibex's isolated per-account
 * directory (`VIBEX_CLOUD_ACCOUNT_DIR`), with zero access to project workspaces.
 *
 * On first use, automatically downloads and SHA-256-verifies the pinned `mused`
 * companion binary into a shared cache under the cloud-assistants runtime root
 * unless the user supplies a custom `musedPath` override.
 */

import { spawn } from "node:child_process";
import crypto from "node:crypto";
import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import readline from "node:readline";

const CALL_TIMEOUT_MS = 60_000;
const SLOW_TIMEOUT_MS = 180_000;
const DOWNLOAD_TIMEOUT_MS = 120_000;
const MAX_ARCHIVE_BYTES = 64 * 1024 * 1024;
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const SIGN_IN_OUTPUT_CAP = 64 * 1024;

const MUSED_VERSION = "0.2.2";
const MUSED_RELEASE_BASE = `https://github.com/yodeput/mused/releases/download/v${MUSED_VERSION}`;

const MUSED_BUILDS = {
  "darwin-arm64": {
    file: `mused-${MUSED_VERSION}-aarch64-apple-darwin.tar.gz`,
    sha256: "e10d2e633cffecee644d9a26ffb3f65b13591c68a7d9fa0605228413b3653243",
    archive: "tar.gz",
    binName: "mused",
  },
  "darwin-x64": {
    file: `mused-${MUSED_VERSION}-x86_64-apple-darwin.tar.gz`,
    sha256: "18ee583ae082c5ab613d76ed32213eb8ff57f72f564b23f3e33390f167c78c8b",
    archive: "tar.gz",
    binName: "mused",
  },
  "linux-arm64": {
    file: `mused-${MUSED_VERSION}-aarch64-unknown-linux-musl.tar.gz`,
    sha256: "2879228d7382de3f2673e994bd443e751ac8d1ffec1e4b15a7e3ddb2b91be388",
    archive: "tar.gz",
    binName: "mused",
  },
  "linux-x64": {
    file: `mused-${MUSED_VERSION}-x86_64-unknown-linux-musl.tar.gz`,
    sha256: "0f559c9764283dcb36196456ed5d6dfdaa975f5ab9f51597d533e1e9660e1b5f",
    archive: "tar.gz",
    binName: "mused",
  },
  "win32-x64": {
    file: `mused-${MUSED_VERSION}-x86_64-pc-windows-msvc.zip`,
    sha256: "016295790a44ce27eec44bf512f055885d3a5b2f0c2a7c809d0e3fefc5cbc0e1",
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
};

const EXT_TO_MIME = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
};

const UPLOADED_MARKER_RE = /\n*\[Attached (?:image|file): [^\]\n]*\]\s*$/;

const ACCOUNT_DIR = process.env.VIBEX_CLOUD_ACCOUNT_DIR || process.cwd();
const CONFIG_DIR = path.join(ACCOUNT_DIR, "config");
const DATA_DIR = path.join(ACCOUNT_DIR, "data");
const FILES_DIR = path.join(ACCOUNT_DIR, "files");
const AUTH_FILE_PATH = path.join(CONFIG_DIR, "accounts", "default", "auth.json");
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
    // Fall back to Node's built-in fetch when curl is missing or fails (e.g. older curl flags/TLS).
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
  await Promise.all([
    fs.mkdir(CONFIG_DIR, { recursive: true, mode: 0o700 }),
    fs.mkdir(DATA_DIR, { recursive: true, mode: 0o700 }),
    fs.mkdir(FILES_DIR, { recursive: true, mode: 0o700 }),
  ]);

  const secs = Math.max(20, Math.min(75, Math.trunc(timeoutSeconds)));
  const res = await runCommand(
    binPath,
    ["--json", "login", "--no-attach", "--timeout", String(secs)],
    {
      cwd: FILES_DIR,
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
    await Promise.all([
      fs.mkdir(CONFIG_DIR, { recursive: true, mode: 0o700 }),
      fs.mkdir(DATA_DIR, { recursive: true, mode: 0o700 }),
      fs.mkdir(FILES_DIR, { recursive: true, mode: 0o700 }),
    ]);
    const bin = await ensureMusedBinary();
    const child = spawn(bin, ["mcp", "--enable-raw"], {
      cwd: FILES_DIR,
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
        clientInfo: { name: "vibex-muse-assistant", version: "0.1.2" },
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

const muse = new MusedRpcClient();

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

function normalizeMuseEvents(events) {
  const sorted = events
    .map((ev, index) => ({ ev: asObj(ev), index }))
    .sort((a, b) => {
      const sa = typeof a.ev.seq === "number" ? a.ev.seq : 0;
      const sb = typeof b.ev.seq === "number" ? b.ev.seq : 0;
      return sa - sb || a.index - b.index;
    });

  const messages = [];
  const seenFileSources = new Set();
  let working = false;

  for (const { ev } of sorted) {
    const payload = asObj(ev.payload);
    if (isSubagentAside(payload)) continue;

    const evType = String(ev.type || ev.event_type || payload.type || "").toLowerCase();
    const role = String(payload.role || ev.role || payload.sender || "").toLowerCase();
    const id =
      nonEmptyStr(payload.message_id) ||
      nonEmptyStr(ev.message_id) ||
      nonEmptyStr(ev.id) ||
      `seq:${typeof ev.seq === "number" ? ev.seq : messages.length}`;
    const atMs =
      parseTimestampMs(ev.created_at_ms || ev.timestamp_ms || ev.created_at || payload.created_at) ||
      null;

    const rawText = [payload.display_text, payload.content, ev.display_text, ev.text].find(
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
      messages.push({ remoteMessageId: id, atMs, kind: "error", text: errText });
      working = false;
      continue;
    }

    if (role === "user" || evType.includes("user_message") || evType === "user") {
      const cleanText = rawText.replace(UPLOADED_MARKER_RE, "").trim();
      if (cleanText || attachments.length > 0) {
        messages.push({
          remoteMessageId: id,
          atMs,
          kind: "user",
          text: cleanText,
          attachments,
        });
        working = true;
      }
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
        messages.push({ remoteMessageId: id, atMs, kind: "thought", text: rawText.trim() });
      }
      continue;
    }

    if (role === "assistant" || evType.includes("assistant") || evType.includes("message") || rawText.trim() || attachments.length > 0) {
      const streaming = isEventStreaming(ev, payload);
      const proactive = isProactiveEvent(payload);
      if (streaming) {
        working = true;
      } else if (!proactive) {
        working = false;
      }
      if (rawText.trim() || attachments.length > 0) {
        messages.push({
          remoteMessageId: id,
          atMs,
          kind: "assistant",
          text: rawText.trim(),
          attachments,
          streaming,
          proactive,
        });
      }
    }
  }

  return { messages, working };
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
      const obj = typeof src === "string" ? (() => { try { return asObj(JSON.parse(src)); } catch { return {}; } })() : asObj(src);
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

async function handleVerifyAccount() {
  const startedAt = Date.now();
  const binPath = await ensureMusedBinary();

  let status = await muse.callTool("muse_status", { check_vm: true }, CALL_TIMEOUT_MS, false);
  if (status.authenticated !== true) {
    // Launch interactive browser sign-in automatically during explicit Connect/Reconnect.
    muse.reset();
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

async function handleReadConversation(args) {
  const convId = nonEmptyStr(args.remoteConversationId || args.conversationId) || "main";
  const limit = Math.min(200, Math.max(1, Number(args.limit || 50)));
  const answer = await muse.callTool("muse_history", { ...threadTarget(convId), limit });
  const events = asArr(answer.events);
  if (convId === "main" && !muse.mainThreadId) {
    muse.mainThreadId = events.map((e) => extractEventSession(asObj(e))).find(Boolean) || null;
  }
  const normalized = normalizeMuseEvents(events);
  let working = normalized.working;
  let messages = normalized.messages;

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

async function handleSendMessage(args) {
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

  const stagedFiles = [];
  const images = asArr(args.images);
  if (images.length > 0) {
    await fs.mkdir(FILES_DIR, { recursive: true, mode: 0o700 });
    for (const rawImg of images) {
      const img = asObj(rawImg);
      const b64 = nonEmptyStr(img.dataBase64);
      if (!b64) continue;
      const ext = MIME_TO_EXT[String(img.mimeType || "image/png").toLowerCase()] || ".png";
      const filePath = path.join(FILES_DIR, `out-${crypto.randomUUID()}${ext}`);
      await fs.writeFile(filePath, Buffer.from(b64, "base64"), { mode: 0o600 });
      stagedFiles.push(filePath);
    }
  }

  try {
    await muse
      .callTool(
        "muse_send",
        {
          message: text,
          ...threadTarget(target),
          ...(stagedFiles.length > 0 ? { images: stagedFiles } : {}),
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
  } finally {
    await Promise.all(stagedFiles.map((f) => fs.rm(f, { force: true }).catch(() => {})));
  }

  return {
    remoteConversationId: target,
    ...(nonEmptyStr(args.clientRef) ? { clientRef: nonEmptyStr(args.clientRef) } : {}),
  };
}

async function handleCancelTurn(args) {
  const convId = nonEmptyStr(args.remoteConversationId || args.conversationId) || "main";
  const session = convId === "main" ? muse.mainThreadId : convId;
  await muse.rawMethod("chat.cancel", { body: session ? { session_id: session } : {} });
  return { ok: true };
}

async function handleResolveApproval(args) {
  const askId = nonEmptyStr(args.remoteAskId || args.askId);
  if (!askId) throw new Error("remoteAskId is required");
  const optionId = String(args.optionId || "").toLowerCase();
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
  await fs.mkdir(FILES_DIR, { recursive: true, mode: 0o700 });
  const dest = path.join(FILES_DIR, `in-${crypto.randomUUID()}`);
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

const stdinRl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
let stdinClosed = false;
let inFlightRequests = 0;

function maybeExit() {
  if (stdinClosed && inFlightRequests === 0) {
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
          serverInfo: { name: "vibex-muse-assistant", version: "0.1.2" },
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
  muse.close();
  process.exit(0);
});

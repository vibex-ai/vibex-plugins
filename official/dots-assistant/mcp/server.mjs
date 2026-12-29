#!/usr/bin/env node
/**
 * Official Vibex Dots Cloud Assistant stdio MCP bridge (Node.js 22+, zero dependencies).
 *
 * Connects Vibex Bot Space to the user's primary ChatGPT Dot via pinned
 * `https://chatgpt.com/backend-api/*` requests (`redirect: "error"`), reusing
 * either the local `codex app-server` ChatGPT login or an optional OS-keychain
 * access token provided through plugin settings.
 */

import { spawn } from "node:child_process";
import crypto from "node:crypto";
import readline from "node:readline";

const CHATGPT_ORIGIN = "https://chatgpt.com";
const HTTP_TIMEOUT_MS = 20_000;
const RPC_TIMEOUT_MS = 30_000;
const TOKEN_RENEW_BUFFER_MS = 60_000;
const CODEX_IDLE_SHUTDOWN_MS = 30_000;
const PAGE_SIZE = 32;
const MAX_PAGES = 40;

function asObj(val) {
  return val && typeof val === "object" && !Array.isArray(val) ? val : {};
}

function asArr(val) {
  return Array.isArray(val) ? val : [];
}

function nonEmptyStr(val) {
  return typeof val === "string" && val.trim().length > 0 ? val.trim() : null;
}

function parseTimestampMs(val) {
  if (typeof val === "number" && Number.isFinite(val)) {
    return val > 10_000_000_000 ? Math.trunc(val) : Math.trunc(val * 1000);
  }
  if (typeof val === "string") {
    const t = val.trim();
    if (!t) return null;
    if (/^\d+(?:\.\d+)?$/.test(t)) {
      const n = Number(t);
      if (Number.isFinite(n)) return n > 10_000_000_000 ? Math.trunc(n) : Math.trunc(n * 1000);
    }
    const ms = Date.parse(t);
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

function jwtExpiryMs(token) {
  const parts = String(token || "").split(".");
  if (parts.length < 2) return null;
  try {
    const decoded = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    return typeof decoded.exp === "number" && Number.isFinite(decoded.exp)
      ? decoded.exp * 1000
      : null;
  } catch {
    return null;
  }
}

function validateChatgptRouting(answer) {
  const acct = asObj(answer.account);
  const routing = asObj(acct.workspaceRouting || answer.workspaceRouting);
  const accountId = nonEmptyStr(routing.chatgptAccountId);
  const rawOrigin = nonEmptyStr(routing.backendOrigin);
  if (!accountId || !rawOrigin) {
    throw new Error(
      "signed_out: Codex is not signed in with a ChatGPT account. Run `codex login` or configure a manual token in plugin settings.",
    );
  }
  let parsed;
  try {
    parsed = new URL(rawOrigin);
  } catch {
    throw new Error("refused: Invalid backend origin returned by Codex");
  }
  const cleanRoot =
    parsed.pathname === "/" && !parsed.search && !parsed.hash && !parsed.username && !parsed.password;
  if (parsed.origin !== CHATGPT_ORIGIN || !cleanRoot) {
    throw new Error("refused: Account backend origin is not chatgpt.com");
  }
  return {
    accountId,
    origin: parsed.origin,
    email: nonEmptyStr(acct.email) || undefined,
  };
}

class CodexAuthProvider {
  constructor() {
    this.child = null;
    this.rl = null;
    this.nextId = 1;
    this.pending = new Map();
    this.cachedCreds = null;
    this.idleTimer = null;
  }

  forget() {
    this.cachedCreds = null;
  }

  scheduleIdleClose() {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => this.closeChild(), CODEX_IDLE_SHUTDOWN_MS);
  }

  closeChild() {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    if (this.child && !this.child.killed) {
      this.child.kill();
    }
    this.child = null;
  }

  async ensureChild() {
    if (this.child && !this.child.killed && this.child.exitCode === null) {
      return;
    }
    const bin = nonEmptyStr(process.env.DOTS_CODEX_BIN) || "codex";
    const env = { ...process.env };
    const customHome = nonEmptyStr(process.env.DOTS_CODEX_HOME);
    if (customHome) {
      env.CODEX_HOME = customHome;
    }
    const child = spawn(bin, ["app-server"], {
      cwd: process.env.VIBEX_CLOUD_ACCOUNT_DIR || process.cwd(),
      env,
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
      if (this.child === child) this.child = null;
    };

    child.on("error", (err) => {
      const msg =
        err && err.code === "ENOENT"
          ? `signed_out: Codex CLI ('${bin}') was not found. Sign in with Codex CLI or configure accessToken + chatgptAccountId in Dots plugin settings.`
          : String(err && err.message ? err.message : err);
      failAll(msg);
    });
    child.on("exit", (code, signal) => {
      failAll(`codex app-server exited (${signal || code})`);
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
          entry.reject(new Error(nonEmptyStr(msg.error.message) || "codex app-server RPC error"));
        } else {
          entry.resolve(msg.result);
        }
      }
    });

    await this.rpc("initialize", {
      clientInfo: { name: "vibex-dots-assistant", version: "0.1.0" },
      capabilities: {},
    });
    if (child.stdin && !child.stdin.destroyed) {
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "initialized", params: {} }) + "\n");
    }
  }

  rpc(method, params) {
    return new Promise((resolve, reject) => {
      if (!this.child || !this.child.stdin || this.child.stdin.destroyed) {
        reject(new Error("unreachable: codex app-server is not running"));
        return;
      }
      const id = this.nextId++;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`unreachable: codex '${method}' timed out`));
      }, RPC_TIMEOUT_MS);
      this.pending.set(id, { resolve, reject, timer });
      this.child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    });
  }

  async call(method, params) {
    await this.ensureChild();
    try {
      return asObj(await this.rpc(method, params));
    } finally {
      this.scheduleIdleClose();
    }
  }

  async getCredentials(forceRefresh = false) {
    const manualToken = nonEmptyStr(process.env.DOTS_ACCESS_TOKEN);
    const manualAccountId = nonEmptyStr(process.env.DOTS_ACCOUNT_ID);
    if (manualToken && manualAccountId) {
      return {
        token: manualToken,
        accountId: manualAccountId,
        origin: CHATGPT_ORIGIN,
        email: undefined,
      };
    }

    if (!forceRefresh && this.cachedCreds) {
      const exp = jwtExpiryMs(this.cachedCreds.token);
      if (exp === null || exp > Date.now() + TOKEN_RENEW_BUFFER_MS) {
        return this.cachedCreds;
      }
    }

    const readResp = await this.call("account/read", { refreshToken: forceRefresh });
    const routing = validateChatgptRouting(readResp);

    let token =
      nonEmptyStr(asObj(readResp.account).accessToken) ||
      nonEmptyStr(readResp.accessToken);
    const exp = token ? jwtExpiryMs(token) : null;
    if (!token || forceRefresh || (exp !== null && exp <= Date.now() + TOKEN_RENEW_BUFFER_MS)) {
      const refreshed = await this.call("account/chatgptAuthTokens/refresh", {
        reason: "vibex_dots_sync",
        previousAccountId: routing.accountId,
      });
      token =
        nonEmptyStr(refreshed.accessToken) ||
        nonEmptyStr(asObj(refreshed.tokens).accessToken) ||
        token;
    }

    if (!token) {
      throw new Error(
        "signed_out: Could not obtain a ChatGPT access token from Codex. Run `codex login` first.",
      );
    }

    this.cachedCreds = {
      token,
      accountId: routing.accountId,
      origin: routing.origin,
      email: routing.email,
    };
    return this.cachedCreds;
  }
}

const auth = new CodexAuthProvider();
let cachedRoom = null;

function classifyChatgptStatus(status, isSend) {
  const msg = `ChatGPT returned HTTP ${status}`;
  if (status === 401 || status === 403) return new Error("signed_out: " + msg);
  if (status === 404) return new Error("not_found: " + msg);
  if (status === 429) return new Error("rate_limited: " + msg);
  if (status >= 400 && status < 500 && status !== 408) return new Error(msg);
  return new Error((isSend ? "unknown_outcome: " : "unreachable: ") + msg);
}

async function chatgptRequest(apiPath, body = null, isSend = false) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const creds = await auth.getCredentials(attempt > 0);
    const url = new URL(apiPath, creds.origin);
    if (url.origin !== CHATGPT_ORIGIN) {
      throw new Error("refused: Blocked non-chatgpt.com request target");
    }
    let res;
    try {
      res = await fetch(url, {
        method: body ? "POST" : "GET",
        redirect: "error",
        signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
        headers: {
          Authorization: `Bearer ${creds.token}`,
          "ChatGPT-Account-ID": creds.accountId,
          Accept: "application/json",
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    } catch (err) {
      const detail = err && err.message ? err.message : String(err);
      throw new Error((isSend ? "unknown_outcome: " : "unreachable: ") + detail);
    }

    if (res.status === 401 && attempt === 0) {
      auth.forget();
      cachedRoom = null;
      continue;
    }
    if (!res.ok) {
      throw classifyChatgptStatus(res.status, isSend);
    }
    try {
      return asObj(await res.json());
    } catch {
      throw new Error(
        (isSend ? "unknown_outcome: " : "unreachable: ") +
          "ChatGPT returned a non-JSON response body",
      );
    }
  }
  throw new Error("signed_out: ChatGPT rejected credentials after refresh");
}

function roomApiPath(roomId) {
  return `/backend-api/messaging/rooms/${encodeURIComponent(roomId)}`;
}

async function findPrimaryDot() {
  let cursor = null;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const params = new URLSearchParams({
      limit: "25",
      include_room_preview: "false",
      ...(cursor ? { cursor } : {}),
    });
    const answer = await chatgptRequest(`/backend-api/tbo?${params.toString()}`);
    const primary = asArr(answer.items).find((item) => asObj(item).is_primary === true);
    if (primary) return asObj(primary);
    const next =
      nonEmptyStr(answer.cursor) ||
      nonEmptyStr(answer.next_cursor) ||
      nonEmptyStr(answer.nextCursor);
    if (!next || next === cursor) return null;
    cursor = next;
  }
  return null;
}

async function resolveRoom() {
  if (cachedRoom) return cachedRoom;
  const dot = await findPrimaryDot();
  const dotId = nonEmptyStr(dot && dot.id) || nonEmptyStr(dot && dot.tbo_id);
  const roomId = nonEmptyStr(dot && dot.messaging_room_id);
  if (!dotId || !roomId) {
    throw new Error("not_found: This ChatGPT account does not have an active primary Dot");
  }
  const [me, room] = await Promise.all([
    chatgptRequest("/backend-api/me"),
    chatgptRequest(roomApiPath(roomId)),
  ]);
  const selfUserId = nonEmptyStr(me.id);
  if (!selfUserId || room.id !== roomId || room.aeon_id !== dotId) {
    throw new Error("unreachable: ChatGPT room ownership check did not match the primary Dot");
  }
  const dotMemberIds = new Set();
  for (const rawMember of asArr(room.members)) {
    const member = asObj(rawMember);
    const uid = nonEmptyStr(member.account_user_id);
    if (member.aeon_id === dotId && uid && uid !== selfUserId) {
      dotMemberIds.add(uid);
    }
  }
  cachedRoom = {
    id: roomId,
    selfUserId,
    dotMemberIds,
    displayName: nonEmptyStr(me.name) || undefined,
    email: nonEmptyStr(me.email) || undefined,
  };
  return cachedRoom;
}

function isHiddenItem(item) {
  const meta = asObj(item.metadata);
  return Boolean(
    item.hidden ||
      item.is_hidden ||
      item.is_visually_hidden_from_conversation ||
      meta.hidden ||
      meta.is_hidden ||
      meta.is_visually_hidden_from_conversation ||
      item.deleted ||
      item.is_deleted ||
      item.deleted_at,
  );
}

function extractRawAssistantText(rawMsg) {
  const msg = asObj(rawMsg);
  if (isHiddenItem(msg) || asObj(msg.author).role !== "assistant") return "";
  const channel = nonEmptyStr(msg.channel) || nonEmptyStr(asObj(msg.metadata).channel);
  if (channel && channel !== "final" && channel !== "commentary") return "";
  const recipient = nonEmptyStr(msg.recipient);
  if (recipient && recipient !== "all") return "";
  const content = asObj(msg.content);
  if (content.content_type !== "text" && content.content_type !== "multimodal_text") return "";
  if (typeof content.text === "string") return content.text;
  return asArr(content.parts)
    .filter((p) => typeof p === "string")
    .join("\n");
}

function normalizeRoomMessage(rawItem, room) {
  const item = asObj(rawItem);
  const id = nonEmptyStr(item.id);
  if (!id || isHiddenItem(item)) return null;

  const channel = nonEmptyStr(item.channel) || nonEmptyStr(asObj(item.metadata).channel);
  if (channel && channel !== "final" && channel !== "commentary") return null;
  const recipient = nonEmptyStr(item.recipient);
  if (recipient && recipient !== "all") return null;

  const atMs = parseTimestampMs(item.created_at);
  const rawMessages = Array.isArray(item.raw_messages) ? item.raw_messages : null;
  const content = asObj(item.content);
  const text = rawMessages
    ? rawMessages.map(extractRawAssistantText).filter(Boolean).join("\n\n")
    : typeof content.text === "string"
      ? content.text
      : "";

  const attachments = rawMessages
    ? []
    : asArr(content.attachments || item.attachments).map((rawAtt) => {
        const att = asObj(rawAtt);
        return {
          name: nonEmptyStr(att.name) || nonEmptyStr(att.filename) || "file",
          mimeType: nonEmptyStr(att.mime_type) || "application/octet-stream",
        };
      });

  if (!text.trim() && attachments.length === 0) return null;

  const senderId = nonEmptyStr(item.account_user_id);
  if (!rawMessages && senderId === room.selfUserId) {
    return {
      remoteMessageId: id,
      atMs,
      kind: "user",
      text,
      attachments,
      clientRef: nonEmptyStr(item.request_id) || undefined,
    };
  }
  if (!rawMessages && !(senderId && room.dotMemberIds.has(senderId))) {
    return null;
  }
  if (channel === "commentary") {
    return {
      remoteMessageId: id,
      atMs,
      kind: "thought",
      text: text.trim(),
    };
  }
  return {
    remoteMessageId: id,
    atMs,
    kind: "assistant",
    text: text.trim(),
    attachments,
    streaming: item.status === "in_progress",
    proactive: false,
  };
}

async function handleVerifyAccount() {
  const creds = await auth.getCredentials(false);
  const room = await resolveRoom();
  return {
    remoteAccountId: creds.accountId,
    displayName: room.displayName || undefined,
    email: room.email || creds.email || undefined,
  };
}

async function handleReadConversation(args) {
  const limit = Math.min(200, Math.max(1, Number(args.limit || 50)));
  const room = await resolveRoom();
  const collected = new Map();
  let before = null;

  for (let page = 0; page < MAX_PAGES && collected.size < limit; page += 1) {
    const size = Math.min(PAGE_SIZE, limit - collected.size);
    const params = new URLSearchParams({
      limit: String(size),
      ...(before ? { before } : {}),
    });
    const answer = await chatgptRequest(`${roomApiPath(room.id)}/messages?${params.toString()}`);
    const items = asArr(answer.items);
    const prevCount = collected.size;
    for (const raw of items) {
      const id = nonEmptyStr(asObj(raw).id);
      if (id) collected.set(id, raw);
    }
    const nextCursor =
      nonEmptyStr(answer.prev_cursor) || nonEmptyStr(asObj(items[0]).id);
    if (
      collected.size === prevCount ||
      items.length < size ||
      !nextCursor ||
      nextCursor === before
    ) {
      break;
    }
    before = nextCursor;
  }

  const messages = Array.from(collected.values())
    .map((item, idx) => ({ msg: normalizeRoomMessage(item, room), idx }))
    .filter((entry) => entry.msg !== null)
    .sort((a, b) => (a.msg.atMs || 0) - (b.msg.atMs || 0) || a.idx - b.idx)
    .map((entry) => entry.msg);

  const anyStreaming = messages.some((m) => m.kind === "assistant" && m.streaming === true);
  return {
    messages,
    working: anyStreaming ? true : null,
    approvals: [],
  };
}

async function handleSendMessage(args) {
  if (asArr(args.images).length > 0) {
    throw new Error("Dots supports text-only messages");
  }
  const text = typeof args.text === "string" ? args.text : "";
  const room = await resolveRoom();
  const ref = nonEmptyStr(args.clientRef) || crypto.randomUUID();
  const sent = await chatgptRequest(
    `${roomApiPath(room.id)}/messages`,
    {
      content: { text: text.replace(/\r\n?/g, "\n") },
      request_id: ref,
      idempotency_token: ref,
      timezone_offset_min: new Date().getTimezoneOffset(),
    },
    true,
  );
  return {
    remoteConversationId: "main",
    ...(nonEmptyStr(sent.id) ? { remoteMessageId: nonEmptyStr(sent.id) } : {}),
    clientRef: ref,
  };
}

const TOOL_HANDLERS = {
  cloud_verify_account: handleVerifyAccount,
  cloud_read_conversation: handleReadConversation,
  cloud_send_message: handleSendMessage,
};

function writeResponse(payload) {
  process.stdout.write(JSON.stringify(payload) + "\n");
}

const stdinRl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });

stdinRl.on("line", async (line) => {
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
          serverInfo: { name: "vibex-dots-assistant", version: "0.1.0" },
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
            description: `Dots Cloud Assistant tool: ${name}`,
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
            content: [{ type: "text", text: `Unsupported Dots connector tool: ${toolName}` }],
          },
        });
      }
      return;
    }
    try {
      const result = await handler(args);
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
    } catch (err) {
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
    }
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
  auth.closeChild();
  process.exit(0);
});

process.on("SIGTERM", () => {
  auth.closeChild();
  process.exit(0);
});

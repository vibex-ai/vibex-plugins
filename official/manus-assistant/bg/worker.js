import { host, vibex } from "@vibex-ai/api";

// Official Vibex Manus Cloud Assistant Connector — Headless QuickJS Worker.
// Talks strictly to Manus Open API v2 (`https://api.manus.ai/v2/*`) via the
// host-enforced HTTP proxy with zero local workspace or filesystem access.

const MANUS_API_BASE = "https://api.manus.ai/v2";
const MANUS_HOME_URL = "https://manus.im/app";
const MANUS_MAIN_TASK_ID = "agent-default-main_task";
const MANUS_DEFAULT_AGENT_ID = "agent-default";

const SUBTASKS_CACHE_TTL_MS = 6000;
const SUBTASKS_LIMIT = 20;
const SUBTASK_READS_PER_POLL = 4;
const SUBTASK_EVENTS_LIMIT = 60;
const SUBTASK_MAX_STEPS = 12;
const SUBTASK_STEP_MAX_CHARS = 400;

const BINARY_CONFIRM_TYPES = new Set([
  "gmailSendAction",
  "outlookSendMailsAction",
  "googleCalendarCreate",
  "googleCalendarUpdate",
  "googleCalendarDelete",
  "outlookCalendarCreate",
  "outlookCalendarUpdate",
  "outlookCalendarDelete",
  "terminalExecute",
  "shopifyAction",
  "videoGenerateApprovalRequest",
  "deployAction",
  "webdevRunAction",
  "mapreduceAction",
]);

const EXTERNAL_APP_ONLY_TYPES = new Set([
  "webdevRequestSecrets",
  "metaMarketingAction",
  "needConnectMyBrowser",
  "selfConfigSaveAction",
  "addonInteraction",
]);

// Per-account warm caches kept inside the isolated worker isolate.
const agentsByConv = new Map();
const subtasksCache = new Map();
const subtaskStepsCache = new Map();

function nonEmptyStr(val) {
  return typeof val === "string" && val.trim().length > 0 ? val.trim() : null;
}

function asObj(val) {
  return val && typeof val === "object" && !Array.isArray(val) ? val : {};
}

function asArr(val) {
  return Array.isArray(val) ? val : [];
}

function mapTaskId(convId) {
  const clean = nonEmptyStr(convId);
  if (!clean || clean === "main") return MANUS_MAIN_TASK_ID;
  return clean;
}

function requireApiKey(args) {
  const key = nonEmptyStr(args && args.apiKey);
  if (!key) {
    throw new Error("signed_out: No Manus API key is configured for this account");
  }
  return key;
}

function buildQuery(params) {
  const parts = [];
  for (const [k, v] of Object.entries(params || {})) {
    if (v === undefined || v === null) continue;
    parts.push(encodeURIComponent(k) + "=" + encodeURIComponent(String(v)));
  }
  return parts.length > 0 ? "?" + parts.join("&") : "";
}

function parseJsonSafe(raw) {
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function parseTimestampMs(val) {
  if (typeof val === "number" && Number.isFinite(val)) {
    return val > 10_000_000_000 ? Math.trunc(val) : Math.trunc(val * 1000);
  }
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (!trimmed) return null;
    if (/^\d+$/.test(trimmed)) {
      const n = Number(trimmed);
      if (Number.isFinite(n)) {
        return n > 10_000_000_000 ? Math.trunc(n) : Math.trunc(n * 1000);
      }
    }
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function classifyHttpFailure(status, payload, rawBody, isSend) {
  const msg =
    nonEmptyStr(payload && payload.message) ||
    nonEmptyStr(payload && payload.error) ||
    (rawBody ? String(rawBody).slice(0, 240) : "Manus returned HTTP " + status);
  if (status === 401 || status === 403) {
    return new Error("signed_out: " + msg);
  }
  if (status === 404) {
    return new Error("not_found: " + msg);
  }
  if (status === 429) {
    return new Error("rate_limited: " + msg);
  }
  if (status >= 500 || status === 408) {
    return new Error((isSend ? "unknown_outcome: " : "unreachable: ") + msg);
  }
  return new Error(msg);
}

async function apiGet(apiKey, method, query) {
  const url = MANUS_API_BASE + "/" + method + buildQuery(query);
  let res;
  try {
    res = await vibex.http.request({
      method: "GET",
      url,
      headers: {
        "x-manus-api-key": apiKey,
        Accept: "application/json",
      },
      timeoutMs: 25000,
    });
  } catch (err) {
    throw new Error("unreachable: " + (err && err.message ? err.message : String(err)));
  }
  const payload =
    res && res.json && typeof res.json === "object"
      ? res.json
      : parseJsonSafe(res && res.body);
  if (!res || !res.ok) {
    throw classifyHttpFailure(res ? res.status : 0, payload, res && res.body, false);
  }
  if (payload && payload.ok === false) {
    const code = String(payload.code || "").toLowerCase();
    const detail = nonEmptyStr(payload.message) || nonEmptyStr(payload.error) || "Manus request failed";
    if (code.includes("auth") || code.includes("unauthorized")) {
      throw new Error("signed_out: " + detail);
    }
    if (code.includes("rate")) {
      throw new Error("rate_limited: " + detail);
    }
    throw new Error(detail);
  }
  return payload || {};
}

async function apiPost(apiKey, method, body, isSend) {
  const url = MANUS_API_BASE + "/" + method;
  let res;
  try {
    res = await vibex.http.request({
      method: "POST",
      url,
      headers: {
        "x-manus-api-key": apiKey,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body,
      timeoutMs: 28000,
    });
  } catch (err) {
    const detail = err && err.message ? err.message : String(err);
    throw new Error((isSend ? "unknown_outcome: " : "unreachable: ") + detail);
  }
  const payload =
    res && res.json && typeof res.json === "object"
      ? res.json
      : parseJsonSafe(res && res.body);
  if (!res || !res.ok) {
    throw classifyHttpFailure(res ? res.status : 0, payload, res && res.body, isSend);
  }
  if (payload && payload.ok === false) {
    const detail = nonEmptyStr(payload.message) || nonEmptyStr(payload.error) || "Manus rejected request";
    throw new Error(detail);
  }
  return payload || {};
}

function extractContentText(content) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    const parts = [];
    for (const part of content) {
      if (typeof part === "string") {
        parts.push(part);
      } else if (part && typeof part === "object") {
        const t = nonEmptyStr(part.text) || nonEmptyStr(part.content);
        if (t) parts.push(t);
      }
    }
    return parts.join("\n");
  }
  if (content && typeof content === "object") {
    return nonEmptyStr(content.text) || nonEmptyStr(content.content) || "";
  }
  return "";
}

function extractAttachments(container) {
  const obj = asObj(container);
  const raw = [
    ...asArr(obj.attachments),
    ...asArr(obj.files),
    ...asArr(obj.file_attachments),
  ];
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    const rec = asObj(item);
    const source =
      nonEmptyStr(rec.url) ||
      nonEmptyStr(rec.download_url) ||
      nonEmptyStr(rec.file_url) ||
      nonEmptyStr(rec.source);
    const name =
      nonEmptyStr(rec.file_name) ||
      nonEmptyStr(rec.filename) ||
      nonEmptyStr(rec.name) ||
      "attachment";
    const key = source || name;
    if (seen.has(key)) continue;
    seen.add(key);
    const mimeType =
      nonEmptyStr(rec.mime_type) ||
      nonEmptyStr(rec.content_type) ||
      nonEmptyStr(rec.mimeType) ||
      "application/octet-stream";
    out.push({
      name,
      mimeType,
      ...(source ? { source } : {}),
    });
  }
  return out;
}

function schemaTakesBooleanAccept(schema) {
  const obj = asObj(schema);
  const props = asObj(obj.properties);
  const acceptProp = asObj(props.accept);
  if (acceptProp.type !== "boolean") return false;
  const required = asArr(obj.required).filter((k) => typeof k === "string");
  return required.every((k) => k === "accept");
}

function extractApprovalFromStatus(statusUpdate, fallbackId) {
  const detail = asObj(statusUpdate);
  const agentStatus = String(detail.agent_status || detail.status || "").toLowerCase();
  if (agentStatus !== "waiting") return null;

  const confirm = asObj(
    detail.confirmation || detail.confirm_action || detail.action_confirmation || detail.interaction,
  );
  const askId =
    nonEmptyStr(confirm.id) ||
    nonEmptyStr(confirm.action_id) ||
    nonEmptyStr(detail.confirmation_id) ||
    nonEmptyStr(detail.id) ||
    fallbackId;
  if (!askId) return null;

  const askKind =
    nonEmptyStr(confirm.type) ||
    nonEmptyStr(confirm.action_type) ||
    nonEmptyStr(detail.confirmation_type) ||
    nonEmptyStr(detail.type) ||
    "confirmation";
  const title =
    nonEmptyStr(confirm.title) ||
    nonEmptyStr(detail.title) ||
    nonEmptyStr(detail.summary) ||
    "Manus needs your confirmation";
  const description =
    nonEmptyStr(confirm.description) ||
    nonEmptyStr(confirm.message) ||
    nonEmptyStr(detail.description) ||
    nonEmptyStr(detail.message) ||
    "";

  const isBinary =
    !EXTERNAL_APP_ONLY_TYPES.has(askKind) &&
    (BINARY_CONFIRM_TYPES.has(askKind) ||
      schemaTakesBooleanAccept(confirm.input_schema || confirm.schema || detail.input_schema));

  if (isBinary) {
    return {
      remoteAskId: askId,
      remoteAskKind: askKind,
      title,
      detail: description,
      options: [
        { id: "allow_once", label: "Allow once", kind: "allow_once" },
        { id: "reject_once", label: "Deny", kind: "reject_once" },
      ],
    };
  }

  return {
    remoteAskId: askId,
    remoteAskKind: askKind,
    title,
    detail:
      description ||
      "This confirmation requires interactive input in the Manus web application.",
    options: [],
    externalUrl: MANUS_HOME_URL,
  };
}

function extractSubtaskSteps(rawEvents) {
  const steps = [];
  for (const raw of rawEvents.slice().reverse()) {
    const ev = asObj(raw);
    const kind = String(ev.type || ev.event_type || "").toLowerCase();
    const content = extractContentText(ev.content || ev.text || ev.explanation || ev.summary).trim();
    const toolName = nonEmptyStr(ev.tool_used) || nonEmptyStr(ev.tool_name);
    let line = "";
    if (toolName && content) {
      line = toolName + ": " + content;
    } else if (toolName) {
      line = toolName;
    } else if (kind === "thought" || kind === "explanation" || kind === "tool_use" || kind === "step") {
      line = content;
    }
    if (!line) continue;
    const clipped =
      line.length > SUBTASK_STEP_MAX_CHARS
        ? line.slice(0, SUBTASK_STEP_MAX_CHARS - 1) + "…"
        : line;
    steps.push({
      atMs: parseTimestampMs(ev.created_at || ev.timestamp),
      text: clipped,
    });
  }
  return steps.slice(-SUBTASK_MAX_STEPS);
}

async function fetchSubtasks(apiKey, accountId, convId, oldestAtMs) {
  if (oldestAtMs === null || oldestAtMs === undefined) return [];
  const cacheKey = accountId + ":" + convId;
  const agentId =
    agentsByConv.get(cacheKey) || (convId === "main" ? MANUS_DEFAULT_AGENT_ID : null);
  if (!agentId) return [];

  const subKey = accountId + ":" + agentId;
  const cached = subtasksCache.get(subKey);
  let rawTasks;
  if (cached && Date.now() - cached.fetchedAtMs < SUBTASKS_CACHE_TTL_MS) {
    rawTasks = cached.tasks;
  } else {
    try {
      const resp = await apiGet(apiKey, "task.list", {
        scope: "agent_subtask",
        agent_id: agentId,
        limit: SUBTASKS_LIMIT,
      });
      rawTasks = asArr(resp.data);
    } catch {
      rawTasks = [];
    }
    subtasksCache.set(subKey, { fetchedAtMs: Date.now(), tasks: rawTasks });
  }

  const relevant = rawTasks.filter((t) => {
    const task = asObj(t);
    const status = String(task.status || "").toLowerCase();
    const created = parseTimestampMs(task.created_at);
    return Boolean(nonEmptyStr(task.id)) && created !== null && created >= oldestAtMs && status !== "deleted";
  });

  const toRefresh = [];
  for (const raw of relevant) {
    const task = asObj(raw);
    const id = nonEmptyStr(task.id);
    if (!id) continue;
    const status = String(task.status || "");
    const updated = parseTimestampMs(task.updated_at) || 0;
    const fp = status + ":" + updated;
    const existing = subtaskStepsCache.get(accountId + ":" + id);
    if (existing && existing.fingerprint === fp) continue;
    toRefresh.push({
      id,
      fp,
      created: parseTimestampMs(task.created_at) || 0,
    });
  }
  toRefresh.sort((a, b) => b.created - a.created);

  for (const item of toRefresh.slice(0, SUBTASK_READS_PER_POLL)) {
    try {
      const resp = await apiGet(apiKey, "task.listMessages", {
        task_id: item.id,
        limit: SUBTASK_EVENTS_LIMIT,
        order: "desc",
        verbose: "true",
      });
      const steps = extractSubtaskSteps(asArr(resp.messages));
      subtaskStepsCache.set(accountId + ":" + item.id, {
        fingerprint: item.fp,
        steps,
      });
    } catch {
      // Non-fatal; keep previous steps if any.
    }
  }

  const out = [];
  for (const raw of relevant) {
    const task = asObj(raw);
    const id = nonEmptyStr(task.id);
    if (!id) continue;
    const rawStatus = String(task.status || "").toLowerCase();
    const status =
      rawStatus === "error" || rawStatus === "failed"
        ? "failed"
        : rawStatus === "stopped" || rawStatus === "completed"
          ? "completed"
          : "in_progress";
    const cachedSteps = subtaskStepsCache.get(accountId + ":" + id);
    out.push({
      remoteMessageId: "task:" + id,
      atMs: parseTimestampMs(task.created_at),
      kind: "subtask",
      subtask: {
        title: nonEmptyStr(task.title) || "Subtask",
        status,
        updatedAtMs: parseTimestampMs(task.updated_at),
        steps: cachedSteps ? cachedSteps.steps : [],
      },
    });
  }
  return out;
}

async function verifyAccount(args) {
  const apiKey = requireApiKey(args);
  const resp = await apiGet(apiKey, "user.me", {});
  const user = asObj(resp.user && typeof resp.user === "object" ? resp.user : resp);
  const remoteAccountId =
    nonEmptyStr(user.user_id) || nonEmptyStr(user.id) || nonEmptyStr(resp.user_id);
  if (!remoteAccountId) {
    throw new Error("unreachable: Manus user.me did not return a user_id");
  }
  return {
    remoteAccountId,
    displayName: nonEmptyStr(user.name) || nonEmptyStr(user.nickname) || undefined,
    email: nonEmptyStr(user.email) || undefined,
  };
}

async function listConversations(args) {
  const apiKey = requireApiKey(args);
  const accountId = String((args && args.accountId) || "default");
  const resp = await apiGet(apiKey, "agent.list", {});
  const agents = asArr(resp.data);

  let mainTaskId = null;
  try {
    const detail = await apiGet(apiKey, "task.detail", { task_id: MANUS_MAIN_TASK_ID });
    mainTaskId = nonEmptyStr(asObj(detail.task).id);
  } catch {
    // Fall back to first agent's task_id.
  }
  if (!mainTaskId && agents.length > 0) {
    mainTaskId = nonEmptyStr(asObj(agents[0]).task_id);
  }

  const others = [];
  for (const raw of agents) {
    const item = asObj(raw);
    const taskId = nonEmptyStr(item.task_id);
    const agentId = nonEmptyStr(item.id);
    if (!taskId || !agentId) continue;
    const isMain = taskId === mainTaskId || taskId === MANUS_MAIN_TASK_ID;
    agentsByConv.set(accountId + ":" + (isMain ? "main" : taskId), agentId);
    if (isMain) continue;
    others.push({
      remoteConversationId: taskId,
      title: nonEmptyStr(item.nickname) || nonEmptyStr(item.about) || taskId,
      updatedAtMs: parseTimestampMs(item.updated_at),
    });
  }

  for (const conv of others) {
    if (conv.updatedAtMs !== null) continue;
    try {
      const detail = await apiGet(apiKey, "task.detail", { task_id: conv.remoteConversationId });
      conv.updatedAtMs = parseTimestampMs(asObj(detail.task).updated_at);
    } catch {
      // Optional enrichment only.
    }
  }

  others.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
  return { conversations: others };
}

async function readConversation(args) {
  const apiKey = requireApiKey(args);
  const accountId = String((args && args.accountId) || "default");
  const convId = nonEmptyStr(args && (args.remoteConversationId || args.conversationId)) || "main";
  const limit = Math.min(200, Math.max(1, Number((args && args.limit) || 50)));
  const taskId = mapTaskId(convId);

  const resp = await apiGet(apiKey, "task.listMessages", {
    task_id: taskId,
    limit,
    order: "desc",
    verbose: "true",
  });

  const rawMessages = asArr(resp.messages).slice().reverse();
  const normalized = [];
  const approvals = [];
  let working = null;
  let oldestAtMs = null;

  for (const raw of rawMessages) {
    const item = asObj(raw);
    const id = nonEmptyStr(item.id) || nonEmptyStr(item.message_id);
    const atMs = parseTimestampMs(item.created_at || item.timestamp);
    if (atMs !== null && (oldestAtMs === null || atMs < oldestAtMs)) {
      oldestAtMs = atMs;
    }

    const type = String(item.type || item.message_type || "").toLowerCase();
    const role = String(item.role || item.sender || "").toLowerCase();

    if (type === "status_update" || item.status_update) {
      const statusObj = asObj(item.status_update || item.detail || item);
      const st = String(statusObj.agent_status || statusObj.status || "").toLowerCase();
      if (st === "running" || st === "thinking" || st === "working" || st === "waiting") {
        working = true;
      } else if (st === "idle" || st === "stopped" || st === "completed" || st === "finished" || st === "error") {
        working = false;
      }
      const approval = extractApprovalFromStatus(statusObj, id);
      if (approval) {
        approvals.push(approval);
      }
      continue;
    }

    if (!id) continue;

    if (type === "error" || item.is_error === true) {
      const errText = extractContentText(item.content || item.error || item.message);
      if (errText) {
        normalized.push({ remoteMessageId: id, atMs, kind: "error", text: errText });
      }
      continue;
    }

    const attachments = extractAttachments(item);
    const text = extractContentText(item.content || item.text || item.message);
    const explanation = nonEmptyStr(item.explanation);
    const toolUsed = nonEmptyStr(item.tool_used) || nonEmptyStr(item.tool_name);

    if (role === "user" || type === "user_message" || type === "user") {
      if (text || attachments.length > 0) {
        normalized.push({
          remoteMessageId: id,
          atMs,
          kind: "user",
          text,
          attachments,
          clientRef: nonEmptyStr(item.client_ref) || nonEmptyStr(item.request_id) || undefined,
        });
      }
      continue;
    }

    if (explanation && !text && !toolUsed) {
      normalized.push({ remoteMessageId: id, atMs, kind: "thought", text: explanation });
      continue;
    }

    if (toolUsed) {
      const stRaw = String(item.status || "").toLowerCase();
      const status =
        stRaw === "error" || stRaw === "failed"
          ? "failed"
          : stRaw === "running" || stRaw === "in_progress"
            ? "in_progress"
            : "completed";
      normalized.push({
        remoteMessageId: id,
        atMs,
        kind: "step",
        title: toolUsed,
        detail: explanation || text,
        status,
      });
      continue;
    }

    if (text || attachments.length > 0) {
      normalized.push({
        remoteMessageId: id,
        atMs,
        kind: "assistant",
        text,
        attachments,
        streaming: item.streaming === true || String(item.status || "").toLowerCase() === "streaming",
        proactive: item.proactive === true || type === "proactive_message",
      });
    }
  }

  // Merge subtask cards chronologically.
  const subtasks = await fetchSubtasks(apiKey, accountId, convId, oldestAtMs);
  const merged = [...normalized, ...subtasks].sort((a, b) => (a.atMs || 0) - (b.atMs || 0));

  // Deduplicate pending approvals by remoteAskId (newest wins).
  const dedupedApprovals = [];
  const seenAsk = new Set();
  for (let i = approvals.length - 1; i >= 0; i -= 1) {
    const ask = approvals[i];
    if (seenAsk.has(ask.remoteAskId)) continue;
    seenAsk.add(ask.remoteAskId);
    dedupedApprovals.unshift(ask);
  }

  return {
    messages: merged,
    working,
    approvals: dedupedApprovals,
  };
}

async function sendMessage(args) {
  const apiKey = requireApiKey(args);
  const convId = nonEmptyStr(args && (args.remoteConversationId || args.conversationId)) || "main";
  const taskId = mapTaskId(convId);
  const text = typeof (args && args.text) === "string" ? args.text : "";
  const images = asArr(args && args.images);

  const attachments = [];
  for (const rawImg of images) {
    const img = asObj(rawImg);
    const mimeType = nonEmptyStr(img.mimeType) || "image/png";
    const dataBase64 = nonEmptyStr(img.dataBase64);
    if (!dataBase64) continue;
    attachments.push({
      type: "image",
      data: "data:" + mimeType + ";base64," + dataBase64,
    });
  }

  const body = {
    task_id: taskId,
    message: text,
    ...(attachments.length > 0 ? { attachments } : {}),
  };

  const resp = await apiPost(apiKey, "task.sendMessage", body, true);
  const remoteMessageId =
    nonEmptyStr(resp.message_id) ||
    nonEmptyStr(asObj(resp.message).id) ||
    nonEmptyStr(resp.id) ||
    undefined;

  return {
    remoteConversationId: convId,
    ...(remoteMessageId ? { remoteMessageId } : {}),
    ...(nonEmptyStr(args && args.clientRef) ? { clientRef: nonEmptyStr(args.clientRef) } : {}),
  };
}

async function cancelTurn(args) {
  const apiKey = requireApiKey(args);
  const convId = nonEmptyStr(args && (args.remoteConversationId || args.conversationId)) || "main";
  await apiPost(apiKey, "task.stop", { task_id: mapTaskId(convId) }, false);
  return { ok: true };
}

async function resolveApproval(args) {
  const apiKey = requireApiKey(args);
  const convId = nonEmptyStr(args && (args.remoteConversationId || args.conversationId)) || "main";
  const askId = nonEmptyStr(args && (args.remoteAskId || args.askId));
  const askKind = nonEmptyStr(args && args.remoteAskKind) || "confirmation";
  const optionId = String((args && args.optionId) || "").toLowerCase();
  if (!askId) {
    throw new Error("remoteAskId is required");
  }
  const accept = optionId === "allow_once" || optionId === "allow_always" || optionId === "accept";
  await apiPost(
    apiKey,
    "task.confirmAction",
    {
      task_id: mapTaskId(convId),
      action_id: askId,
      confirmation_id: askId,
      type: askKind,
      accept,
      input: { accept },
    },
    false,
  );
  return { ok: true };
}

host.on("agent.tool.invoke", async (req) => {
  const callId = req && req.callId;
  const toolName = req && req.toolName;
  const args = (req && req.arguments) || {};
  if (!callId || !toolName) return;

  try {
    let result;
    if (toolName === "cloud_verify_account") {
      result = await verifyAccount(args);
    } else if (toolName === "cloud_list_conversations") {
      result = await listConversations(args);
    } else if (toolName === "cloud_read_conversation") {
      result = await readConversation(args);
    } else if (toolName === "cloud_send_message") {
      result = await sendMessage(args);
    } else if (toolName === "cloud_cancel_turn") {
      result = await cancelTurn(args);
    } else if (toolName === "cloud_resolve_approval") {
      result = await resolveApproval(args);
    } else {
      throw new Error("Unsupported Manus connector tool: " + toolName);
    }
    await vibex.agent.respondTool({ callId, ok: true, result });
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    try {
      await vibex.agent.respondTool({ callId, ok: false, error: message });
    } catch {
      // Ignore if host request already timed out.
    }
  }
});

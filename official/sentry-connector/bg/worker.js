import { host, vibex } from "@vibex-ai/api";

// Official Vibex Sentry Connector — Headless Warm QuickJS Background Worker
// Handles agentTools, inbound webhooks, and scheduled polling on Desktop (headless)
// and vibex-server while maintaining a warm-pool seen-issue cache in memory.

const DEFAULT_BASE_URL = "https://sentry.io";
const DEFAULT_QUERY = "is:unresolved";

const KV_SEEN_ISSUES_KEY = "sentry:seen_issues:v1";
const KV_POLL_STATE_KEY = "sentry:poll_state:v1";
const KV_WEBHOOK_ALERTS_KEY = "sentry:webhook_alerts:v1";
const KV_TOOL_LOG_KEY = "sentry:tool_log:v1";

// Warm-pool in-memory state preserved across invocations until worker TTL eviction.
const warmState = {
  seenHydrated: false,
  seenIssueIds: new Set(),
  lastPollAtMs: 0,
  pollRuns: 0,
};

function normalizeBaseUrl(raw) {
  const trimmed = String(raw || DEFAULT_BASE_URL).trim();
  if (!trimmed) return DEFAULT_BASE_URL;
  return trimmed.replace(/\/+$/, "");
}

function clampInt(raw, min, max, fallback) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

function safeJsonParse(raw) {
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function loadSettings() {
  const res = await vibex.app.settings();
  const values = (res && res.values) || {};
  return {
    baseUrl: normalizeBaseUrl(values.baseUrl || DEFAULT_BASE_URL),
    organization: String(values.organization || "").trim(),
    project: String(values.project || "").trim(),
    defaultQuery: String(values.defaultQuery || DEFAULT_QUERY).trim() || DEFAULT_QUERY,
    showStatusBadge: typeof values.showStatusBadge === "boolean" ? values.showStatusBadge : true,
  };
}

async function checkAuthToken() {
  const res = await vibex.secrets.has("authToken");
  return Boolean(res && (res.configured || res.has));
}

async function sentryApi(settings, method, apiPath, body) {
  const hasToken = await checkAuthToken();
  if (!hasToken) {
    throw new Error(
      "Sentry authToken is not configured. Open Config Center -> Plugins -> Sentry Connector -> Settings to save your token.",
    );
  }
  const url = settings.baseUrl + "/api/0" + apiPath;
  const req = {
    method,
    url,
    headers: {
      Authorization: "Bearer ${secret:authToken}",
      "Content-Type": "application/json",
    },
  };
  if (body !== undefined && body !== null) {
    req.body = body;
  }
  const res = await vibex.http.request(req);
  if (!res || !res.ok) {
    const detail =
      (res && res.json && (res.json.detail || res.json.message)) ||
      (res && res.body ? String(res.body).slice(0, 240) : "HTTP " + (res ? res.status : "error"));
    throw new Error("Sentry API error (" + (res ? res.status : "network") + "): " + detail);
  }
  if (res.json !== undefined && res.json !== null) return res.json;
  return safeJsonParse(res.body) ?? {};
}

function summarizeIssue(item) {
  const issue = item && typeof item === "object" ? item : {};
  const project = issue.project && typeof issue.project === "object" ? issue.project : {};
  const meta = issue.metadata && typeof issue.metadata === "object" ? issue.metadata : {};
  return {
    id: String(issue.id || ""),
    shortId: String(issue.shortId || ""),
    title: String(issue.title || meta.value || meta.type || "Untitled Issue"),
    culprit: String(issue.culprit || meta.filename || ""),
    level: String(issue.level || "error").toLowerCase(),
    status: String(issue.status || "unresolved").toLowerCase(),
    count: Number(issue.count || 0),
    userCount: Number(issue.userCount || 0),
    firstSeen: String(issue.firstSeen || ""),
    lastSeen: String(issue.lastSeen || ""),
    permalink: String(issue.permalink || ""),
    projectSlug: String(project.slug || ""),
    projectName: String(project.name || project.slug || ""),
    isUnhandled: Boolean(issue.isUnhandled),
    issueType: String(issue.issueType || issue.type || "error"),
    assignedTo:
      issue.assignedTo && typeof issue.assignedTo === "object"
        ? String(issue.assignedTo.name || issue.assignedTo.email || "")
        : "",
  };
}

function extractReleaseName(event) {
  if (!event || typeof event !== "object") return "";
  if (typeof event.release === "string") return event.release;
  if (event.release && typeof event.release === "object") {
    return String(event.release.version || event.release.shortVersion || "");
  }
  if (Array.isArray(event.tags)) {
    const found = event.tags.find((tg) => tg && tg.key === "release");
    if (found && found.value) return String(found.value);
  }
  return "";
}

function extractTagsMap(event) {
  const out = {};
  if (!event || !Array.isArray(event.tags)) return out;
  for (const tag of event.tags) {
    if (!tag || !tag.key) continue;
    const key = String(tag.key);
    if (out[key] === undefined) {
      out[key] = String(tag.value ?? "");
    }
  }
  return out;
}

function extractExceptionBlocks(event) {
  const entries = Array.isArray(event && event.entries) ? event.entries : [];
  const excEntry = entries.find((e) => e && e.type === "exception");
  const values =
    excEntry && excEntry.data && Array.isArray(excEntry.data.values)
      ? excEntry.data.values
      : [];
  return values.map((ex) => {
    const rawFrames =
      ex && ex.stacktrace && Array.isArray(ex.stacktrace.frames)
        ? ex.stacktrace.frames
        : [];
    const frames = rawFrames.slice(-20).map((f) => ({
      filename: String(f.filename || f.absPath || f.module || "<unknown>"),
      function: String(f.function || "<anonymous>"),
      lineNo: typeof f.lineNo === "number" ? f.lineNo : null,
      colNo: typeof f.colNo === "number" ? f.colNo : null,
      inApp: Boolean(f.inApp),
      contextLine: typeof f.contextLine === "string" ? f.contextLine.trim() : "",
    }));
    return {
      type: String(ex.type || "Error"),
      value: String(ex.value || ""),
      mechanism: ex.mechanism && ex.mechanism.type ? String(ex.mechanism.type) : "",
      handled: ex.mechanism && typeof ex.mechanism.handled === "boolean" ? ex.mechanism.handled : null,
      frames,
    };
  });
}

function extractBreadcrumbs(event) {
  const entries = Array.isArray(event && event.entries) ? event.entries : [];
  const crumbEntry = entries.find((e) => e && e.type === "breadcrumbs");
  const values =
    crumbEntry && crumbEntry.data && Array.isArray(crumbEntry.data.values)
      ? crumbEntry.data.values
      : [];
  return values.slice(-12).map((c) => {
    let summary = String(c.message || "");
    if (!summary && c.data && typeof c.data === "object") {
      const parts = [];
      if (c.data.method) parts.push(String(c.data.method));
      if (c.data.url) parts.push(String(c.data.url));
      if (c.data.status_code !== undefined) parts.push("HTTP " + c.data.status_code);
      if (parts.length === 0) {
        parts.push(JSON.stringify(c.data).slice(0, 120));
      }
      summary = parts.join(" ");
    }
    return {
      timestamp: String(c.timestamp || ""),
      category: String(c.category || c.type || "default"),
      level: String(c.level || "info"),
      message: summary.slice(0, 220),
    };
  });
}

function formatEventStacktraceText(exceptions) {
  if (!Array.isArray(exceptions) || exceptions.length === 0) {
    return "(No stacktrace frames recorded on this event)";
  }
  const sections = [];
  for (const ex of exceptions) {
    const header = ex.type + (ex.value ? ": " + ex.value : "");
    const lines = [header];
    if (ex.frames.length === 0) {
      lines.push("  (no frames)");
    } else {
      for (const frame of ex.frames) {
        const loc =
          frame.filename +
          (frame.lineNo !== null ? ":" + frame.lineNo : "") +
          (frame.colNo !== null ? ":" + frame.colNo : "");
        const tag = frame.inApp ? "[app]" : "[lib]";
        lines.push("  " + tag + " at " + frame.function + " (" + loc + ")");
        if (frame.contextLine) {
          lines.push("        > " + frame.contextLine.slice(0, 160));
        }
      }
    }
    sections.push(lines.join("\n"));
  }
  return sections.join("\n\n");
}

function summarizeEvent(event) {
  const tags = extractTagsMap(event);
  const exceptions = extractExceptionBlocks(event);
  const breadcrumbs = extractBreadcrumbs(event);
  const entries = Array.isArray(event && event.entries) ? event.entries : [];
  const reqEntry = entries.find((e) => e && e.type === "request");
  const reqData = reqEntry && reqEntry.data ? reqEntry.data : null;
  return {
    eventId: String(event.eventID || event.id || ""),
    dateCreated: String(event.dateCreated || event.datetime || ""),
    title: String(event.title || event.message || ""),
    culprit: String(event.culprit || ""),
    release: extractReleaseName(event),
    environment: String(tags.environment || ""),
    tags,
    request: reqData
      ? {
          method: String(reqData.method || ""),
          url: String(reqData.url || ""),
        }
      : null,
    exceptions,
    formattedStacktrace: formatEventStacktraceText(exceptions),
    breadcrumbs,
  };
}

function buildIssueQuery(rawQuery, status, defaultQuery) {
  let q = String(rawQuery || "").trim();
  if (!q) {
    q = status && status !== "all" ? "is:" + status : defaultQuery;
  } else if (status && status !== "all" && !q.includes("is:")) {
    q = "is:" + status + " " + q;
  }
  return q;
}

async function listIssues(args) {
  const settings = await loadSettings();
  const org = String((args && args.organization) || settings.organization || "").trim();
  const project = String((args && args.project) || settings.project || "").trim();
  if (!org) {
    throw new Error(
      "Sentry organization slug is required (pass organization or configure it in Settings).",
    );
  }
  const limit = clampInt(args && args.limit, 1, 50, 15);
  const status = args && args.status ? String(args.status).trim().toLowerCase() : "";
  const query = buildIssueQuery(args && args.query, status, settings.defaultQuery);
  const basePath = project
    ? "/projects/" + encodeURIComponent(org) + "/" + encodeURIComponent(project) + "/issues/"
    : "/organizations/" + encodeURIComponent(org) + "/issues/";
  const params = [];
  if (query) params.push("query=" + encodeURIComponent(query));
  params.push("limit=" + limit);
  const raw = await sentryApi(settings, "GET", basePath + "?" + params.join("&"));
  const items = Array.isArray(raw) ? raw.map(summarizeIssue) : [];
  return {
    organization: org,
    project: project || null,
    query,
    count: items.length,
    issues: items,
  };
}

async function getIssueEvents(args) {
  const settings = await loadSettings();
  const issueId = String((args && args.issueId) || "").trim();
  if (!issueId) throw new Error("issueId is required");
  const limit = clampInt(args && args.limit, 1, 10, 3);
  const encodedId = encodeURIComponent(issueId);
  const [issueRaw, eventsRaw] = await Promise.all([
    sentryApi(settings, "GET", "/issues/" + encodedId + "/"),
    sentryApi(settings, "GET", "/issues/" + encodedId + "/events/?full=true"),
  ]);
  let rawList = Array.isArray(eventsRaw) ? eventsRaw.slice(0, limit) : [];
  const hasEntries = rawList.some((ev) => ev && Array.isArray(ev.entries) && ev.entries.length > 0);
  if (!hasEntries) {
    try {
      const latest = await sentryApi(settings, "GET", "/issues/" + encodedId + "/events/latest/");
      if (latest && typeof latest === "object") {
        rawList = [latest, ...rawList.filter((ev) => (ev.eventID || ev.id) !== (latest.eventID || latest.id))].slice(0, limit);
      }
    } catch {
      // Fall back to existing list when /events/latest/ is unavailable
    }
  }
  const issue = summarizeIssue(issueRaw);
  const events = rawList.map(summarizeEvent);
  const latestEvent = events[0] || null;
  return {
    issue,
    culprit: (latestEvent && latestEvent.culprit) || issue.culprit,
    release: (latestEvent && latestEvent.release) || "",
    environment: (latestEvent && latestEvent.environment) || "",
    latestStacktrace: latestEvent ? latestEvent.formattedStacktrace : "",
    latestTags: latestEvent ? latestEvent.tags : {},
    latestBreadcrumbs: latestEvent ? latestEvent.breadcrumbs : [],
    eventCountReturned: events.length,
    events,
  };
}

async function resolveIssue(args) {
  const settings = await loadSettings();
  const issueId = String((args && args.issueId) || "").trim();
  const status = String((args && args.status) || "").trim().toLowerCase();
  if (!issueId) throw new Error("issueId is required");
  if (!["resolved", "ignored", "unresolved"].includes(status)) {
    throw new Error("status must be one of: resolved, ignored, unresolved");
  }
  const updated = await sentryApi(
    settings,
    "PUT",
    "/issues/" + encodeURIComponent(issueId) + "/",
    { status },
  );
  return {
    ok: true,
    issue: summarizeIssue(updated),
  };
}

async function addComment(args) {
  const settings = await loadSettings();
  const issueId = String((args && args.issueId) || "").trim();
  const text = String((args && args.text) || "").trim();
  if (!issueId) throw new Error("issueId is required");
  if (!text) throw new Error("text is required");
  const created = await sentryApi(
    settings,
    "POST",
    "/issues/" + encodeURIComponent(issueId) + "/comments/",
    { text },
  );
  return {
    ok: true,
    issueId,
    commentId: String((created && created.id) || ""),
    dateCreated: String((created && created.dateCreated) || new Date().toISOString()),
    text,
  };
}

async function hydrateSeenIssuesCache() {
  if (warmState.seenHydrated) return;
  try {
    const stored = await vibex.storage.get(KV_SEEN_ISSUES_KEY);
    if (Array.isArray(stored)) {
      for (const id of stored) {
        if (typeof id === "string" && id) warmState.seenIssueIds.add(id);
      }
    }
  } catch {
    // Non-fatal
  }
  warmState.seenHydrated = true;
}

async function persistSeenIssuesCache() {
  const compact = Array.from(warmState.seenIssueIds).slice(-400);
  warmState.seenIssueIds = new Set(compact);
  try {
    await vibex.storage.set(KV_SEEN_ISSUES_KEY, compact);
  } catch {
    // Non-fatal
  }
}

async function pollNewIssues(args) {
  await hydrateSeenIssuesCache();
  const nestedArgs = args && args.arguments && typeof args.arguments === "object" ? args.arguments : {};
  const limit = clampInt(args && args.limit !== undefined ? args.limit : nestedArgs.limit, 1, 50, 10);
  const listed = await listIssues({ limit, status: "unresolved" });
  const newlyDiscovered = [];
  for (const issue of listed.issues) {
    if (!issue.id) continue;
    if (!warmState.seenIssueIds.has(issue.id)) {
      warmState.seenIssueIds.add(issue.id);
      newlyDiscovered.push(issue);
    }
  }
  const nowMs = Date.now();
  warmState.lastPollAtMs = nowMs;
  warmState.pollRuns += 1;
  await persistSeenIssuesCache();
  const pollSummary = {
    lastPollAtMs: nowMs,
    lastPollAt: new Date(nowMs).toISOString(),
    pollRuns: warmState.pollRuns,
    organization: listed.organization,
    project: listed.project,
    totalChecked: listed.issues.length,
    newlyDiscoveredCount: newlyDiscovered.length,
    warmCacheSize: warmState.seenIssueIds.size,
    newIssues: newlyDiscovered,
  };
  try {
    await vibex.storage.set(KV_POLL_STATE_KEY, {
      lastPollAtMs: pollSummary.lastPollAtMs,
      lastPollAt: pollSummary.lastPollAt,
      totalChecked: pollSummary.totalChecked,
      newlyDiscoveredCount: pollSummary.newlyDiscoveredCount,
      warmCacheSize: pollSummary.warmCacheSize,
    });
  } catch {
    // Non-fatal
  }
  return pollSummary;
}

async function handleWebhook(args) {
  await hydrateSeenIssuesCache();
  const payloadObj =
    (args && args.json && typeof args.json === "object" ? args.json : null) ||
    safeJsonParse(args && args.bodyText) ||
    (args && typeof args === "object" ? args : {});
  const data = payloadObj && typeof payloadObj.data === "object" && payloadObj.data ? payloadObj.data : {};
  const rawIssue = data.issue || payloadObj.issue || null;
  const rawEvent = data.event || payloadObj.event || null;
  const issueSummary = rawIssue ? summarizeIssue(rawIssue) : null;
  const issueId = String(
    (issueSummary && issueSummary.id) ||
      (rawEvent && rawEvent.issue_id) ||
      "",
  );
  if (issueId) {
    warmState.seenIssueIds.add(issueId);
    await persistSeenIssuesCache();
  }
  const alert = {
    id: String((args && args.deliveryId) || "wh-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6)),
    receivedAt: new Date(Number((args && args.receivedAtMs) || Date.now())).toISOString(),
    eventType: String((args && args.eventType) || payloadObj.resource || "issue"),
    action: String(payloadObj.action || "triggered"),
    issueId,
    shortId: String((issueSummary && issueSummary.shortId) || ""),
    title: String(
      (issueSummary && issueSummary.title) ||
        (rawEvent && (rawEvent.title || rawEvent.message)) ||
        data.triggered_rule ||
        "Sentry Webhook Alert",
    ),
    culprit: String((issueSummary && issueSummary.culprit) || (rawEvent && rawEvent.culprit) || ""),
    level: String((issueSummary && issueSummary.level) || (rawEvent && rawEvent.level) || "error"),
    project: String((issueSummary && issueSummary.projectSlug) || payloadObj.project_slug || ""),
    permalink: String((issueSummary && issueSummary.permalink) || (rawEvent && rawEvent.web_url) || ""),
    triggeredRule: String(data.triggered_rule || ""),
  };

  let existing = [];
  try {
    const stored = await vibex.storage.get(KV_WEBHOOK_ALERTS_KEY);
    if (Array.isArray(stored)) existing = stored;
  } catch {
    // Non-fatal
  }
  const nextAlerts = [alert, ...existing.filter((item) => item && item.id !== alert.id)].slice(0, 30);
  try {
    await vibex.storage.set(KV_WEBHOOK_ALERTS_KEY, nextAlerts);
  } catch {
    // Non-fatal
  }
  return {
    accepted: true,
    alert,
    storedAlertsCount: nextAlerts.length,
  };
}

async function recordToolLog(toolName, status, summary) {
  const entry = {
    id: Date.now() + "-" + Math.random().toString(36).slice(2, 6),
    toolName,
    status,
    source: "worker",
    summary: String(summary || "").slice(0, 160),
    at: new Date().toISOString().slice(11, 19),
  };
  try {
    const existing = await vibex.storage.get(KV_TOOL_LOG_KEY);
    const list = Array.isArray(existing) ? existing : [];
    await vibex.storage.set(KV_TOOL_LOG_KEY, [entry, ...list].slice(0, 20));
  } catch {
    // Non-fatal
  }
}

host.on("agent.tool.invoke", async (req) => {
  const callId = req && req.callId;
  const toolName = req && req.toolName;
  const args = (req && req.arguments) || {};
  if (!callId || !toolName) return;

  try {
    let result;
    if (toolName === "list_issues") {
      result = await listIssues(args);
      await recordToolLog(toolName, "ok", "Listed " + result.count + " issues");
    } else if (toolName === "get_issue_events") {
      result = await getIssueEvents(args);
      await recordToolLog(toolName, "ok", result.issue.shortId + " (" + result.eventCountReturned + " events)");
    } else if (toolName === "resolve_issue") {
      result = await resolveIssue(args);
      await recordToolLog(toolName, "ok", result.issue.shortId + " -> " + result.issue.status);
    } else if (toolName === "add_comment") {
      result = await addComment(args);
      await recordToolLog(toolName, "ok", "Commented on issue " + result.issueId);
    } else if (toolName === "poll_new_issues") {
      result = await pollNewIssues(args);
      await recordToolLog(toolName, "ok", result.newlyDiscoveredCount + " new / " + result.totalChecked + " checked");
    } else if (toolName === "handle_webhook") {
      result = await handleWebhook(args);
      await recordToolLog(toolName, "ok", result.alert.eventType + ":" + result.alert.action + " " + result.alert.shortId);
    } else {
      throw new Error("Unsupported Sentry tool: " + toolName);
    }
    await vibex.agent.respondTool({ callId, ok: true, result });
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    await recordToolLog(toolName, "error", message);
    try {
      await vibex.agent.respondTool({ callId, ok: false, error: message });
    } catch {
      // Ignore if host request already timed out
    }
  }
});

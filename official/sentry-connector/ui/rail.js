import { host, vibex } from "@vibex-ai/api";
import { mount, signal, computed, View, Text, Scroll, Button, Input, TextView } from "@vibex-ai/ui";
import { cond, each } from "nsh:rt";

// Official Vibex Sentry Connector v0.1.0 — Native GPUI Right Rail Panel
// Supports Sentry Cloud & Self-Hosted Sentry, formatted stacktrace inspection,
// one-click Send to Agent to Fix, one-click Resolve, webhook alerts, and 6 pure-JS Agent Tools.

const DEFAULT_BASE_URL = "https://sentry.io";
const DEFAULT_QUERY = "is:unresolved";

const KV_SEEN_ISSUES_KEY = "sentry:seen_issues:v1";
const KV_POLL_STATE_KEY = "sentry:poll_state:v1";
const KV_WEBHOOK_ALERTS_KEY = "sentry:webhook_alerts:v1";
const KV_TOOL_LOG_KEY = "sentry:tool_log:v1";
const KV_SUMMARY_KEY = "sentry:ui_summary:v1";

// ---------------------------------------------------------------------------
// Localization Table (en, zh-CN, zh-TW, ja)
// ---------------------------------------------------------------------------

const STRINGS = {
  en: {
    appTitle: "Sentry",
    statusConnected: "Connected",
    statusSelfHosted: "Self-Hosted",
    statusSetup: "Setup Required",
    tabIssues: "Issues",
    tabDetail: "Stacktrace",
    tabTools: "Tools & Alerts",
    searchPlaceholder: "Sentry query (e.g. is:unresolved level:error)…",
    searchBtn: "Search",
    refreshBtn: "Refresh",
    pollBtn: "Poll Now",
    filterUnresolved: "Unresolved",
    filterAll: "All",
    filterIgnored: "Ignored",
    setupTitle: "Connect Sentry Cloud or Self-Hosted",
    setupBody: "Your Sentry Auth Token stays strictly in your OS Keychain and is injected only by Vibex's Rust HTTP proxy. Plaintext credentials never enter the JS sandbox.",
    setupStep1: "1. Open Config Center → Plugins → Sentry Connector → Settings and paste your Sentry Auth Token.",
    setupStep2: "2. Fill in your Organization Slug (and optional Project Slug or Self-Hosted Base URL).",
    recheckBtn: "Check Connection",
    missingOrgHint: "Set your Sentry Organization Slug in Plugin Settings to load issues.",
    emptyIssues: "No matching Sentry issues found for the current query.",
    emptyDetail: "Select an issue from the Issues tab to inspect its formatted stacktrace, tags, breadcrumbs, and send it to your active Agent.",
    sendToAgentBtn: "Send to Agent to Fix",
    resolveBtn: "Resolve",
    reopenBtn: "Reopen",
    ignoreBtn: "Ignore",
    openSentryBtn: "Open in Sentry",
    commentPlaceholder: "Add triage note or fix reference to Sentry issue…",
    commentSubmitBtn: "Comment",
    eventsCount: "{n} events",
    usersCount: "{n} users",
    releasePrefix: "Release",
    envPrefix: "Env",
    culpritPrefix: "Culprit",
    alertsHeading: "Recent Webhook Alerts",
    noAlertsYet: "No inbound Sentry webhook alerts recorded yet.",
    toolsHeading: "Pure-JS Agent Tools (Desktop + Headless Worker)",
    toolsSub: "Exposed automatically to every Agent in Vibex and backed by bg/worker.js on headless servers.",
    recentCallsHeading: "Recent Tool Invocations",
    noCallsYet: "Ask an Agent to triage a Sentry issue or click Poll Now to observe tool calls here.",
    toastSentAgent: "Sent Sentry issue & stacktrace to active Agent session",
    toastResolved: "Updated Sentry issue status",
    toastCommented: "Posted comment to Sentry issue",
    toastPolled: "Sentry poll complete: {n} new issue(s)",
    toastAuthMissing: "Configure authToken and organization in Sentry Connector Settings first",
    toastErrorPrefix: "Sentry error",
    badgeSetup: "Sentry · Setup",
    badgeReady: "Sentry",
    badgeIssues: "Sentry · {n}",
  },
  "zh-CN": {
    appTitle: "Sentry 监控",
    statusConnected: "已连接",
    statusSelfHosted: "自托管",
    statusSetup: "待配置凭证",
    tabIssues: "异常列表",
    tabDetail: "堆栈详情",
    tabTools: "工具与告警",
    searchPlaceholder: "Sentry 检索语法（如 is:unresolved level:error）…",
    searchBtn: "检索",
    refreshBtn: "刷新",
    pollBtn: "立即轮询",
    filterUnresolved: "未解决",
    filterAll: "全部",
    filterIgnored: "已忽略",
    setupTitle: "连接 Sentry 云端或自托管实例",
    setupBody: "你的 Sentry Auth Token 仅存储在系统密钥链中，由 Vibex Rust HTTP 代理在宿主侧代签注入，明文密钥绝不进入插件沙箱。",
    setupStep1: "1. 前往 配置中心 → 插件 → Sentry 错误监控连接器 → 配置，粘贴 Auth Token。",
    setupStep2: "2. 填写 Organization Slug（可选填写 Project Slug 或自托管 Base URL）。",
    recheckBtn: "重新检测连接",
    missingOrgHint: "请先在插件配置中填写 Sentry 组织标识（Organization Slug）。",
    emptyIssues: "当前筛选条件下未找到 Sentry 异常。",
    emptyDetail: "在「异常列表」中点击任意条目，即可查看格式化堆栈、标签、面包屑，并一键发给当前 Agent 修复。",
    sendToAgentBtn: "发给 Agent 修复",
    resolveBtn: "标记已解决",
    reopenBtn: "重新打开",
    ignoreBtn: "忽略",
    openSentryBtn: "在 Sentry 打开",
    commentPlaceholder: "向当前 Sentry 异常添加排查结论或提交链接…",
    commentSubmitBtn: "评论",
    eventsCount: "{n} 次事件",
    usersCount: "{n} 位用户",
    releasePrefix: "版本",
    envPrefix: "环境",
    culpritPrefix: "触发位置",
    alertsHeading: "近期 Webhook 实时告警",
    noAlertsYet: "暂未收到入站 Sentry Webhook 告警。",
    toolsHeading: "纯 JS Agent 工具（桌面端 + 后台常驻 Worker）",
    toolsSub: "已自动暴露给所有 Vibex Agent，离线与 vibex-server 场景由 bg/worker.js 接管。",
    recentCallsHeading: "近期工具调用日志",
    noCallsYet: "让 Agent 排查 Sentry 异常或点击「立即轮询」，调用记录会实时显示于此。",
    toastSentAgent: "已将 Sentry 异常与堆栈上下文发送到当前 Agent 会话",
    toastResolved: "已更新 Sentry 异常状态",
    toastCommented: "已发送评论到 Sentry 异常",
    toastPolled: "Sentry 轮询完成：发现 {n} 条新异常",
    toastAuthMissing: "请先在配置中心填写 authToken 与 organization",
    toastErrorPrefix: "Sentry 错误",
    badgeSetup: "Sentry · 待配置",
    badgeReady: "Sentry",
    badgeIssues: "Sentry · {n}",
  },
  "zh-TW": {
    appTitle: "Sentry 監控",
    statusConnected: "已連線",
    statusSelfHosted: "自託管",
    statusSetup: "待設定憑證",
    tabIssues: "異常清單",
    tabDetail: "堆疊詳情",
    tabTools: "工具與告警",
    searchPlaceholder: "Sentry 查詢語法（如 is:unresolved）…",
    searchBtn: "查詢",
    refreshBtn: "重新整理",
    pollBtn: "立即輪詢",
    filterUnresolved: "未解決",
    filterAll: "全部",
    filterIgnored: "已忽略",
    setupTitle: "連線 Sentry 雲端或自託管執行個體",
    setupBody: "你的 Sentry Auth Token 僅保存在系統鑰匙圈中，由 Vibex Rust HTTP 代理注入標頭，明文金鑰絕不進入沙盒。",
    setupStep1: "1. 前往 設定中心 → 外掛 → Sentry 錯誤監控連接器 → 設定，貼上 Auth Token。",
    setupStep2: "2. 填寫 Organization Slug（可選填 Project Slug 或自託管 Base URL）。",
    recheckBtn: "重新檢查連線",
    missingOrgHint: "請先在外掛設定中填寫 Sentry Organization Slug。",
    emptyIssues: "目前查詢條件下找不到 Sentry 異常。",
    emptyDetail: "在「異常清單」選擇任意條目，即可檢視堆疊與麵包屑並一鍵傳送給 Agent 修復。",
    sendToAgentBtn: "傳給 Agent 修復",
    resolveBtn: "標記已解決",
    reopenBtn: "重新開啟",
    ignoreBtn: "忽略",
    openSentryBtn: "在 Sentry 開啟",
    commentPlaceholder: "新增排查筆記或修復連結…",
    commentSubmitBtn: "留言",
    eventsCount: "{n} 次事件",
    usersCount: "{n} 位使用者",
    releasePrefix: "版本",
    envPrefix: "環境",
    culpritPrefix: "觸發位置",
    alertsHeading: "近期 Webhook 告警",
    noAlertsYet: "尚未收到入站 Sentry Webhook 告警。",
    toolsHeading: "純 JS Agent 工具（桌面端 + 背景 Worker）",
    toolsSub: "自動暴露給所有 Vibex Agent，無介面環境由 bg/worker.js 處理。",
    recentCallsHeading: "近期工具呼叫紀錄",
    noCallsYet: "讓 Agent 排查異常或點擊「立即輪詢」以查看呼叫紀錄。",
    toastSentAgent: "已將 Sentry 異常與堆疊傳送至目前 Agent 會話",
    toastResolved: "已更新 Sentry 異常狀態",
    toastCommented: "已張貼留言至 Sentry 異常",
    toastPolled: "Sentry 輪詢完成：發現 {n} 筆新異常",
    toastAuthMissing: "請先於設定中填寫 authToken 與 organization",
    toastErrorPrefix: "Sentry 錯誤",
    badgeSetup: "Sentry · 待設定",
    badgeReady: "Sentry",
    badgeIssues: "Sentry · {n}",
  },
  ja: {
    appTitle: "Sentry",
    statusConnected: "接続済み",
    statusSelfHosted: "セルフホスト",
    statusSetup: "未設定",
    tabIssues: "Issue一覧",
    tabDetail: "スタック",
    tabTools: "ツール・通知",
    searchPlaceholder: "Sentry クエリ（例: is:unresolved level:error）…",
    searchBtn: "検索",
    refreshBtn: "更新",
    pollBtn: "今すぐ取得",
    filterUnresolved: "未解決",
    filterAll: "すべて",
    filterIgnored: "無視",
    setupTitle: "Sentry Cloud / セルフホストに接続",
    setupBody: "Sentry Auth Token は OS キーチェーンにのみ保管され、Vibex ホスト HTTP プロキシ経由で注入されます。",
    setupStep1: "1. 設定センター → プラグイン → Sentry コネクタ → 設定で Auth Token を保存。",
    setupStep2: "2. Organization スラッグ（任意で Project / Base URL）を入力します。",
    recheckBtn: "接続を確認",
    missingOrgHint: "Issue を読み込むにはプラグイン設定で Organization スラッグを設定してください。",
    emptyIssues: "一致する Sentry Issue が見つかりませんでした。",
    emptyDetail: "Issue 一覧から選択するとスタックトレースやブレッドクラムを確認し、Agent に送信できます。",
    sendToAgentBtn: "Agent に修正依頼",
    resolveBtn: "解決済み",
    reopenBtn: "再オープン",
    ignoreBtn: "無視",
    openSentryBtn: "Sentry で開く",
    commentPlaceholder: "調査メモや修正コミットをコメント…",
    commentSubmitBtn: "送信",
    eventsCount: "{n} 件",
    usersCount: "{n} ユーザー",
    releasePrefix: "リリース",
    envPrefix: "環境",
    culpritPrefix: "発生元",
    alertsHeading: "最近の Webhook アラート",
    noAlertsYet: "受信した Sentry Webhook アラートはまだありません。",
    toolsHeading: "純 JS Agent ツール（Desktop + バックグラウンド Worker）",
    toolsSub: "すべての Vibex Agent から自動的に利用できます。",
    recentCallsHeading: "最近のツール実行履歴",
    noCallsYet: "Agent に Sentry 調査を依頼するか「今すぐ取得」を押すと履歴が表示されます。",
    toastSentAgent: "Sentry Issue とスタックをアクティブな Agent に送信しました",
    toastResolved: "Sentry Issue ステータスを更新しました",
    toastCommented: "Sentry Issue にコメントを投稿しました",
    toastPolled: "ポーリング完了：新規 {n} 件",
    toastAuthMissing: "設定で authToken と organization を構成してください",
    toastErrorPrefix: "Sentry エラー",
    badgeSetup: "Sentry · 未設定",
    badgeReady: "Sentry",
    badgeIssues: "Sentry · {n}",
  },
};

function resolveLocaleKey(raw) {
  const s = String(raw || "en").trim();
  if (STRINGS[s]) return s;
  const low = s.toLowerCase();
  if (low.startsWith("zh-tw") || low.startsWith("zh-hk") || low.startsWith("zh-hant")) return "zh-TW";
  if (low.startsWith("zh")) return "zh-CN";
  if (low.startsWith("ja")) return "ja";
  return "en";
}

// ---------------------------------------------------------------------------
// Reactive Signals
// ---------------------------------------------------------------------------

const activeLocale = signal("en");
const isDarkTheme = signal(true);
const activeTab = signal("issues");
const workspaceName = signal("");

const hasAuthToken = signal(false);
const baseUrl = signal(DEFAULT_BASE_URL);
const organization = signal("");
const project = signal("");
const defaultQuery = signal(DEFAULT_QUERY);
const showStatusBadge = signal(true);

const searchQuery = signal(DEFAULT_QUERY);
const statusFilter = signal("unresolved");
const isBusy = signal(false);
const statusError = signal("");

const issues = signal([]);
const selectedIssue = signal(null);
const selectedDetail = signal(null);
const commentDraft = signal("");
const webhookAlerts = signal([]);
const toolLog = signal([]);
const pollState = signal(null);

const seenIssueIds = new Set();
let seenHydrated = false;
let lastBadgeText = null;

function t(key, vars) {
  const table = STRINGS[activeLocale()] || STRINGS.en;
  let out = table[key] || STRINGS.en[key] || key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      out = out.replace("{" + k + "}", String(v));
    }
  }
  return out;
}

function inputText(ev) {
  return typeof ev === "string" ? ev : String(ev?.value ?? "");
}

function normalizeBaseUrl(raw) {
  const trimmed = String(raw || DEFAULT_BASE_URL).trim();
  return trimmed ? trimmed.replace(/\/+$/, "") : DEFAULT_BASE_URL;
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

const isSelfHosted = computed(() => {
  const u = baseUrl().toLowerCase();
  return Boolean(u && !u.startsWith("https://sentry.io"));
});

const isReady = computed(() => hasAuthToken() && Boolean(organization()));

// ---------------------------------------------------------------------------
// Sentry REST API v0 Client (Host-Signed Secret-Injected Proxy)
// ---------------------------------------------------------------------------

async function loadSettings() {
  try {
    const res = await vibex.app.settings();
    const values = (res && res.values) || {};
    baseUrl.set(normalizeBaseUrl(values.baseUrl || DEFAULT_BASE_URL));
    organization.set(String(values.organization || "").trim());
    project.set(String(values.project || "").trim());
    const dq = String(values.defaultQuery || DEFAULT_QUERY).trim() || DEFAULT_QUERY;
    defaultQuery.set(dq);
    if (!searchQuery().trim()) searchQuery.set(dq);
    if (typeof values.showStatusBadge === "boolean") {
      showStatusBadge.set(values.showStatusBadge);
    }
  } catch {
    // Keep defaults
  }
}

async function refreshAuthStatus() {
  try {
    const sec = await vibex.secrets.has("authToken");
    hasAuthToken.set(Boolean(sec && (sec.configured || sec.has)));
  } catch {
    hasAuthToken.set(false);
  }
  pushStatusBadge().catch(() => {});
}

async function sentryApi(method, apiPath, body) {
  if (!hasAuthToken()) {
    await refreshAuthStatus();
    if (!hasAuthToken()) {
      throw new Error(t("toastAuthMissing"));
    }
  }
  const url = baseUrl() + "/api/0" + apiPath;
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
      (res && res.body ? String(res.body).slice(0, 220) : "HTTP " + (res ? res.status : "error"));
    throw new Error("HTTP " + (res ? res.status : "err") + ": " + detail);
  }
  if (res.json !== undefined && res.json !== null) return res.json;
  return safeJsonParse(res.body) ?? {};
}

function summarizeIssue(item) {
  const issue = item && typeof item === "object" ? item : {};
  const proj = issue.project && typeof issue.project === "object" ? issue.project : {};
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
    projectSlug: String(proj.slug || ""),
    projectName: String(proj.name || proj.slug || ""),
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
    if (out[key] === undefined) out[key] = String(tag.value ?? "");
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
      if (parts.length === 0) parts.push(JSON.stringify(c.data).slice(0, 120));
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
    const lines = [ex.type + (ex.value ? ": " + ex.value : "")];
    if (ex.frames.length === 0) {
      lines.push("  (no frames)");
    } else {
      for (const frame of ex.frames) {
        const loc =
          frame.filename +
          (frame.lineNo !== null ? ":" + frame.lineNo : "") +
          (frame.colNo !== null ? ":" + frame.colNo : "");
        const marker = frame.inApp ? "[app]" : "[lib]";
        lines.push("  " + marker + " at " + frame.function + " (" + loc + ")");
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
      ? { method: String(reqData.method || ""), url: String(reqData.url || "") }
      : null,
    exceptions,
    formattedStacktrace: formatEventStacktraceText(exceptions),
    breadcrumbs,
  };
}

function buildDetailMarkdown(detail) {
  if (!detail || !detail.issue) return "";
  const lines = [];
  if (detail.latestStacktrace) {
    lines.push("### Stacktrace");
    lines.push("```text\n" + detail.latestStacktrace + "\n```");
  }
  const tags = detail.latestTags || {};
  const tagEntries = Object.entries(tags).slice(0, 14);
  if (tagEntries.length > 0) {
    lines.push("### Tags");
    for (const [k, v] of tagEntries) {
      lines.push("- **" + k + "**: `" + v + "`");
    }
  }
  const crumbs = Array.isArray(detail.latestBreadcrumbs) ? detail.latestBreadcrumbs : [];
  if (crumbs.length > 0) {
    lines.push("### Breadcrumbs");
    for (const c of crumbs.slice(-8)) {
      const ts = c.timestamp ? c.timestamp.slice(11, 19) + " " : "";
      lines.push("- `" + ts + "[" + c.category + "]` " + (c.message || "(no message)"));
    }
  }
  return lines.join("\n\n");
}

function buildIssueQuery(rawQuery, status) {
  let q = String(rawQuery || "").trim();
  if (!q) {
    q = status && status !== "all" ? "is:" + status : defaultQuery();
  } else if (status && status !== "all" && !q.includes("is:")) {
    q = "is:" + status + " " + q;
  }
  return q;
}

// ---------------------------------------------------------------------------
// Core Operations (Shared by UI AND Pure-JS Agent Tools)
// ---------------------------------------------------------------------------

async function listIssuesOp(args) {
  const org = String((args && args.organization) || organization() || "").trim();
  const proj = String((args && args.project) || project() || "").trim();
  if (!org) throw new Error(t("missingOrgHint"));
  const limit = clampInt(args && args.limit, 1, 50, 15);
  const status = args && args.status ? String(args.status).trim().toLowerCase() : "";
  const query = buildIssueQuery(args && args.query, status);
  const basePath = proj
    ? "/projects/" + encodeURIComponent(org) + "/" + encodeURIComponent(proj) + "/issues/"
    : "/organizations/" + encodeURIComponent(org) + "/issues/";
  const params = [];
  if (query) params.push("query=" + encodeURIComponent(query));
  params.push("limit=" + limit);
  const raw = await sentryApi("GET", basePath + "?" + params.join("&"));
  const list = Array.isArray(raw) ? raw.map(summarizeIssue) : [];
  return {
    organization: org,
    project: proj || null,
    query,
    count: list.length,
    issues: list,
  };
}

async function getIssueEventsOp(args) {
  const issueId = String((args && args.issueId) || "").trim();
  if (!issueId) throw new Error("issueId is required");
  const limit = clampInt(args && args.limit, 1, 10, 3);
  const encodedId = encodeURIComponent(issueId);
  const [issueRaw, eventsRaw] = await Promise.all([
    sentryApi("GET", "/issues/" + encodedId + "/"),
    sentryApi("GET", "/issues/" + encodedId + "/events/?full=true"),
  ]);
  let rawList = Array.isArray(eventsRaw) ? eventsRaw.slice(0, limit) : [];
  const hasEntries = rawList.some((ev) => ev && Array.isArray(ev.entries) && ev.entries.length > 0);
  if (!hasEntries) {
    try {
      const latest = await sentryApi("GET", "/issues/" + encodedId + "/events/latest/");
      if (latest && typeof latest === "object") {
        rawList = [latest, ...rawList.filter((ev) => (ev.eventID || ev.id) !== (latest.eventID || latest.id))].slice(0, limit);
      }
    } catch {
      // Ignore if /events/latest/ unavailable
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

async function resolveIssueOp(args) {
  const issueId = String((args && args.issueId) || "").trim();
  const status = String((args && args.status) || "").trim().toLowerCase();
  if (!issueId) throw new Error("issueId is required");
  if (!["resolved", "ignored", "unresolved"].includes(status)) {
    throw new Error("status must be one of: resolved, ignored, unresolved");
  }
  const updated = await sentryApi("PUT", "/issues/" + encodeURIComponent(issueId) + "/", { status });
  const summary = summarizeIssue(updated);
  issues.set(issues().map((item) => (item.id === summary.id ? summary : item)));
  if (selectedIssue() && selectedIssue().id === summary.id) {
    selectedIssue.set(summary);
    if (selectedDetail()) {
      selectedDetail.set({ ...selectedDetail(), issue: summary });
    }
  }
  persistUiSummary().catch(() => {});
  return { ok: true, issue: summary };
}

async function addCommentOp(args) {
  const issueId = String((args && args.issueId) || "").trim();
  const text = String((args && args.text) || "").trim();
  if (!issueId) throw new Error("issueId is required");
  if (!text) throw new Error("text is required");
  const created = await sentryApi("POST", "/issues/" + encodeURIComponent(issueId) + "/comments/", { text });
  return {
    ok: true,
    issueId,
    commentId: String((created && created.id) || ""),
    dateCreated: String((created && created.dateCreated) || new Date().toISOString()),
    text,
  };
}

async function hydrateSeenIssues() {
  if (seenHydrated) return;
  try {
    const stored = await vibex.storage.get(KV_SEEN_ISSUES_KEY);
    if (Array.isArray(stored)) {
      for (const id of stored) {
        if (typeof id === "string" && id) seenIssueIds.add(id);
      }
    }
  } catch {
    // Non-fatal
  }
  seenHydrated = true;
}

async function pollNewIssuesOp(args) {
  await hydrateSeenIssues();
  const nested = args && args.arguments && typeof args.arguments === "object" ? args.arguments : {};
  const limit = clampInt(args && args.limit !== undefined ? args.limit : nested.limit, 1, 50, 10);
  const listed = await listIssuesOp({ limit, status: "unresolved" });
  const newlyDiscovered = [];
  for (const item of listed.issues) {
    if (!item.id) continue;
    if (!seenIssueIds.has(item.id)) {
      seenIssueIds.add(item.id);
      newlyDiscovered.push(item);
    }
  }
  const compact = Array.from(seenIssueIds).slice(-400);
  seenIssueIds.clear();
  for (const id of compact) seenIssueIds.add(id);
  const nowMs = Date.now();
  const stateSnapshot = {
    lastPollAtMs: nowMs,
    lastPollAt: new Date(nowMs).toISOString(),
    totalChecked: listed.issues.length,
    newlyDiscoveredCount: newlyDiscovered.length,
    warmCacheSize: seenIssueIds.size,
  };
  pollState.set(stateSnapshot);
  try {
    await vibex.storage.set(KV_SEEN_ISSUES_KEY, compact);
    await vibex.storage.set(KV_POLL_STATE_KEY, stateSnapshot);
  } catch {
    // Non-fatal
  }
  return {
    ...stateSnapshot,
    organization: listed.organization,
    project: listed.project,
    newIssues: newlyDiscovered,
  };
}

async function handleWebhookOp(args) {
  await hydrateSeenIssues();
  const payloadObj =
    (args && args.json && typeof args.json === "object" ? args.json : null) ||
    safeJsonParse(args && args.bodyText) ||
    (args && typeof args === "object" ? args : {});
  const data = payloadObj && typeof payloadObj.data === "object" && payloadObj.data ? payloadObj.data : {};
  const rawIssue = data.issue || payloadObj.issue || null;
  const rawEvent = data.event || payloadObj.event || null;
  const issueSummary = rawIssue ? summarizeIssue(rawIssue) : null;
  const issueId = String((issueSummary && issueSummary.id) || (rawEvent && rawEvent.issue_id) || "");
  if (issueId) {
    seenIssueIds.add(issueId);
    vibex.storage.set(KV_SEEN_ISSUES_KEY, Array.from(seenIssueIds).slice(-400)).catch(() => {});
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
  const nextAlerts = [alert, ...webhookAlerts().filter((a) => a && a.id !== alert.id)].slice(0, 30);
  webhookAlerts.set(nextAlerts);
  try {
    await vibex.storage.set(KV_WEBHOOK_ALERTS_KEY, nextAlerts);
  } catch {
    // Non-fatal
  }
  persistUiSummary().catch(() => {});
  return { accepted: true, alert, storedAlertsCount: nextAlerts.length };
}

// ---------------------------------------------------------------------------
// Pure-JS Agent Tool Invocation Handler (Mounted View Parity with bg/worker.js)
// ---------------------------------------------------------------------------

async function recordToolInvocation(toolName, status, summary) {
  const entry = {
    id: Date.now() + "-" + Math.random().toString(36).slice(2, 6),
    toolName,
    status,
    source: "ui",
    summary: String(summary || "").slice(0, 160),
    at: new Date().toISOString().slice(11, 19),
  };
  const next = [entry, ...toolLog()].slice(0, 20);
  toolLog.set(next);
  try {
    await vibex.storage.set(KV_TOOL_LOG_KEY, next);
  } catch {
    // Non-fatal
  }
}

async function handleAgentToolInvoke(req) {
  const callId = req && req.callId;
  const toolName = req && req.toolName;
  const args = (req && req.arguments) || {};
  if (!callId || !toolName) return;

  try {
    await loadSettings();
    await refreshAuthStatus();
    let result;
    if (toolName === "list_issues") {
      result = await listIssuesOp(args);
      await recordToolInvocation(toolName, "ok", "Listed " + result.count + " issues");
    } else if (toolName === "get_issue_events") {
      result = await getIssueEventsOp(args);
      await recordToolInvocation(toolName, "ok", result.issue.shortId + " (" + result.eventCountReturned + " events)");
    } else if (toolName === "resolve_issue") {
      result = await resolveIssueOp(args);
      await recordToolInvocation(toolName, "ok", result.issue.shortId + " -> " + result.issue.status);
    } else if (toolName === "add_comment") {
      result = await addCommentOp(args);
      await recordToolInvocation(toolName, "ok", "Commented on issue " + result.issueId);
    } else if (toolName === "poll_new_issues") {
      result = await pollNewIssuesOp(args);
      await recordToolInvocation(toolName, "ok", result.newlyDiscoveredCount + " new / " + result.totalChecked + " checked");
    } else if (toolName === "handle_webhook") {
      result = await handleWebhookOp(args);
      await recordToolInvocation(toolName, "ok", result.alert.eventType + ":" + result.alert.action);
    } else {
      throw new Error("Unsupported Sentry tool: " + toolName);
    }
    await vibex.agent.respondTool({ callId, ok: true, result });
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    await recordToolInvocation(toolName, "error", message);
    try {
      await vibex.agent.respondTool({ callId, ok: false, error: message });
    } catch {
      // Non-fatal
    }
  }
}

// ---------------------------------------------------------------------------
// UI Actions, Status Badge & Persistence
// ---------------------------------------------------------------------------

async function persistUiSummary() {
  const unresolvedCount = issues().filter((i) => i.status === "unresolved").length;
  try {
    await vibex.storage.set(KV_SUMMARY_KEY, {
      unresolvedCount,
      totalLoaded: issues().length,
      alertCount: webhookAlerts().length,
      organization: organization(),
      project: project(),
      baseUrl: baseUrl(),
      updatedAt: new Date().toISOString(),
    });
  } catch {
    // Non-fatal
  }
  pushStatusBadge().catch(() => {});
}

async function pushStatusBadge() {
  let text = "";
  let tooltip = "Sentry Connector";
  if (showStatusBadge()) {
    if (!hasAuthToken()) {
      text = t("badgeSetup");
      tooltip = t("setupTitle");
    } else {
      const unresolvedCount = issues().filter((i) => i.status === "unresolved").length;
      text = unresolvedCount > 0 ? t("badgeIssues", { n: unresolvedCount }) : t("badgeReady");
      tooltip =
        (organization() ? organization() + (project() ? "/" + project() : "") : baseUrl()) +
        " · " + unresolvedCount + " unresolved";
    }
  }
  if (text === lastBadgeText) return;
  lastBadgeText = text;
  try {
    await vibex.ui.setStatusBadge({ text, tooltip });
  } catch {
    // Non-fatal
  }
}

async function fetchIssues() {
  statusError.set("");
  if (!hasAuthToken() || !organization()) return;
  isBusy.set(true);
  try {
    const res = await listIssuesOp({
      query: searchQuery(),
      status: statusFilter(),
      limit: 25,
    });
    issues.set(res.issues);
    await persistUiSummary();
  } catch (err) {
    statusError.set(err && err.message ? err.message : String(err));
  } finally {
    isBusy.set(false);
  }
}

async function openIssue(item) {
  if (!item || !item.id) return;
  selectedIssue.set(item);
  selectedDetail.set(null);
  activeTab.set("detail");
  statusError.set("");
  isBusy.set(true);
  try {
    const detail = await getIssueEventsOp({ issueId: item.id, limit: 3 });
    selectedIssue.set(detail.issue);
    selectedDetail.set(detail);
  } catch (err) {
    statusError.set(err && err.message ? err.message : String(err));
  } finally {
    isBusy.set(false);
  }
}

async function sendSelectedToAgent() {
  const issue = selectedIssue();
  const detail = selectedDetail();
  if (!issue) return;
  const parts = [
    "Please diagnose and fix this Sentry production issue in the active workspace" +
      (workspaceName() ? " (`" + workspaceName() + "`)" : "") + ":",
    "",
    "- **Issue**: `" + (issue.shortId || issue.id) + "` — " + issue.title,
    "- **Level / Status**: " + issue.level + " / " + issue.status + " (" + issue.count + " events, " + issue.userCount + " users)",
    issue.culprit ? "- **Culprit**: `" + issue.culprit + "`" : "",
    detail && detail.release ? "- **Release**: `" + detail.release + "`" : "",
    detail && detail.environment ? "- **Environment**: `" + detail.environment + "`" : "",
    issue.permalink ? "- **Sentry URL**: " + issue.permalink : "",
    "",
    buildDetailMarkdown(detail),
  ].filter((line) => line !== "");
  try {
    await vibex.agent.sendMessage({ text: parts.join("\n").slice(0, 7500) });
    await vibex.ui.toast({
      title: t("appTitle"),
      message: t("toastSentAgent"),
      level: "success",
    });
  } catch (err) {
    statusError.set(err && err.message ? err.message : String(err));
  }
}

async function updateSelectedStatus(nextStatus) {
  const issue = selectedIssue();
  if (!issue || !issue.id) return;
  statusError.set("");
  isBusy.set(true);
  try {
    await resolveIssueOp({ issueId: issue.id, status: nextStatus });
    await vibex.ui.toast({
      title: t("appTitle"),
      message: t("toastResolved") + ": " + nextStatus,
      level: "success",
    });
  } catch (err) {
    statusError.set(err && err.message ? err.message : String(err));
  } finally {
    isBusy.set(false);
  }
}

async function submitComment() {
  const issue = selectedIssue();
  const text = commentDraft().trim();
  if (!issue || !issue.id || !text) return;
  statusError.set("");
  isBusy.set(true);
  try {
    await addCommentOp({ issueId: issue.id, text });
    commentDraft.set("");
    await vibex.ui.toast({
      title: t("appTitle"),
      message: t("toastCommented"),
      level: "success",
    });
  } catch (err) {
    statusError.set(err && err.message ? err.message : String(err));
  } finally {
    isBusy.set(false);
  }
}

async function runPollNow() {
  statusError.set("");
  isBusy.set(true);
  try {
    const res = await pollNewIssuesOp({ limit: 15 });
    await vibex.ui.toast({
      title: t("appTitle"),
      message: t("toastPolled", { n: res.newlyDiscoveredCount }),
      level: res.newlyDiscoveredCount > 0 ? "warning" : "info",
    });
    await fetchIssues();
  } catch (err) {
    statusError.set(err && err.message ? err.message : String(err));
  } finally {
    isBusy.set(false);
  }
}

async function hydrateFromHost(initialBoot) {
  if (initialBoot) {
    const [locRes, themeRes, wsRes] = await Promise.allSettled([
      vibex.app.locale(),
      vibex.theme.current(),
      vibex.workspace.activeWorkspace(),
    ]);
    if (locRes.status === "fulfilled" && locRes.value) {
      const raw = locRes.value.locale || locRes.value.bcp47;
      if (raw) activeLocale.set(resolveLocaleKey(raw));
    }
    if (themeRes.status === "fulfilled" && themeRes.value && typeof themeRes.value.isDark === "boolean") {
      isDarkTheme.set(themeRes.value.isDark);
    }
    if (wsRes.status === "fulfilled" && wsRes.value && wsRes.value.projectName) {
      workspaceName.set(String(wsRes.value.projectName));
    }
  }

  const [alertsRes, logRes, pollRes] = await Promise.allSettled([
    vibex.storage.get(KV_WEBHOOK_ALERTS_KEY),
    vibex.storage.get(KV_TOOL_LOG_KEY),
    vibex.storage.get(KV_POLL_STATE_KEY),
  ]);
  if (alertsRes.status === "fulfilled" && Array.isArray(alertsRes.value)) {
    webhookAlerts.set(alertsRes.value);
  }
  if (logRes.status === "fulfilled" && Array.isArray(logRes.value)) {
    toolLog.set(logRes.value);
  }
  if (pollRes.status === "fulfilled" && pollRes.value && typeof pollRes.value === "object") {
    pollState.set(pollRes.value);
  }

  if (initialBoot) {
    await loadSettings();
    await refreshAuthStatus();
    if (isReady()) {
      fetchIssues().catch(() => {});
    }
  }
}

// ---------------------------------------------------------------------------
// Host Event Subscriptions
// ---------------------------------------------------------------------------

host.on("agent.tool.invoke", (req) => {
  handleAgentToolInvoke(req).catch(() => {});
});

host.on("command.invoked", (payload) => {
  const cmd = payload && payload.commandId;
  if (cmd === "sentry.refresh") {
    loadSettings().then(() => refreshAuthStatus()).then(() => fetchIssues()).catch(() => {});
  } else if (cmd === "sentry.send-to-agent") {
    sendSelectedToAgent().catch(() => {});
  } else if (cmd === "sentry.poll-now") {
    runPollNow().catch(() => {});
  }
});

host.on("hook.triggered", () => {
  hydrateFromHost(false).catch(() => {});
});

host.on("theme.changed", (payload) => {
  if (payload && typeof payload.isDark === "boolean") {
    isDarkTheme.set(payload.isDark);
  }
});

host.on("locale.changed", (payload) => {
  const raw = typeof payload === "string" ? payload : payload && (payload.locale || payload.bcp47);
  if (raw) activeLocale.set(resolveLocaleKey(raw));
});

host.on("workspace.changed", (payload) => {
  workspaceName.set(payload && payload.projectName ? String(payload.projectName) : "");
  pushStatusBadge().catch(() => {});
});

host.on("settings.changed", () => {
  loadSettings().then(() => refreshAuthStatus()).then(() => {
    if (isReady()) fetchIssues().catch(() => {});
  }).catch(() => {});
});

host.on("visibility", (state) => {
  if (state !== "hidden") {
    hydrateFromHost(false).catch(() => {});
  }
});

// ---------------------------------------------------------------------------
// Native GPUI UI Components
// ---------------------------------------------------------------------------

function levelColor(level) {
  const l = String(level || "error").toLowerCase();
  if (l === "fatal") return "#dc2626";
  if (l === "error") return "#ef4444";
  if (l === "warning") return "#f59e0b";
  return "#3b82f6";
}

function statusChip() {
  return View({
    class: "px-2 py-0.5 rounded-full flex-row items-center gap-1",
    get style() {
      const ok = hasAuthToken();
      const dark = isDarkTheme();
      return {
        backgroundColor: ok
          ? dark ? "rgba(16,185,129,0.16)" : "rgba(5,150,105,0.12)"
          : dark ? "rgba(245,158,11,0.16)" : "rgba(217,119,6,0.12)",
        borderWidth: 1,
        borderColor: ok ? "#10b981" : "#f59e0b",
      };
    },
    children: Text({
      class: "text-[10.5px] font-semibold",
      get style() {
        return { color: hasAuthToken() ? "#10b981" : "#f59e0b" };
      },
      children: () =>
        !hasAuthToken()
          ? t("statusSetup")
          : isSelfHosted()
            ? t("statusSelfHosted")
            : t("statusConnected"),
    }),
  });
}

function renderSetupCard() {
  return View({
    class: "p-3.5 rounded-2xl bg-card border border-border flex-col gap-2.5",
    children: [
      Text({
        class: "text-sm font-semibold text-foreground",
        children: () => t("setupTitle"),
      }),
      Text({
        class: "text-xs text-muted-foreground",
        children: () => t("setupBody"),
      }),
      Text({
        class: "text-xs text-foreground",
        children: () => t("setupStep1"),
      }),
      Text({
        class: "text-xs text-foreground",
        children: () => t("setupStep2"),
      }),
      View({
        class: "flex-row items-center gap-2 pt-1",
        children: [
          Button({
            class: "h-8 px-3 rounded-lg bg-primary items-center justify-center",
            onPress: () =>
              loadSettings()
                .then(() => refreshAuthStatus())
                .then(() => { if (isReady()) fetchIssues(); }),
            children: Text({
              class: "text-xs font-semibold text-primary-foreground",
              children: () => t("recheckBtn"),
            }),
          }),
        ],
      }),
    ],
  });
}

function issueRow(itemAccessor) {
  return Button({
    class: "p-2.5 rounded-xl bg-card border border-border flex-col items-start gap-1",
    get style() {
      const item = itemAccessor();
      const sel = selectedIssue() && item && selectedIssue().id === item.id;
      const dark = isDarkTheme();
      return {
        backgroundColor: sel
          ? dark ? "rgba(139,92,246,0.16)" : "rgba(124,58,237,0.08)"
          : undefined,
        borderColor: sel ? "#8b5cf6" : undefined,
      };
    },
    onPress: () => openIssue(itemAccessor()),
    children: [
      View({
        class: "w-full flex-row items-center justify-between gap-2",
        children: [
          View({
            class: "flex-row items-center gap-1.5",
            children: [
              View({
                class: "px-1.5 py-0.5 rounded-md",
                get style() {
                  const item = itemAccessor();
                  const color = levelColor(item && item.level);
                  return {
                    backgroundColor: isDarkTheme() ? "rgba(239,68,68,0.16)" : "rgba(239,68,68,0.10)",
                    borderWidth: 1,
                    borderColor: color,
                  };
                },
                children: Text({
                  class: "text-[10px] font-semibold",
                  get style() {
                    const item = itemAccessor();
                    return { color: levelColor(item && item.level) };
                  },
                  children: () => {
                    const item = itemAccessor();
                    return item ? item.level.toUpperCase() : "ERROR";
                  },
                }),
              }),
              Text({
                class: "text-[11px] font-semibold text-muted-foreground",
                children: () => {
                  const item = itemAccessor();
                  return item ? (item.shortId || "#" + item.id) : "";
                },
              }),
            ],
          }),
          Text({
            class: "text-[10.5px] font-medium text-muted-foreground",
            children: () => {
              const item = itemAccessor();
              if (!item) return "";
              return t("eventsCount", { n: item.count }) + " · " + t("usersCount", { n: item.userCount });
            },
          }),
        ],
      }),
      Text({
        class: "text-xs font-semibold text-foreground",
        children: () => {
          const item = itemAccessor();
          return item ? item.title : "";
        },
      }),
      Text({
        class: "text-[10.5px] text-muted-foreground",
        children: () => {
          const item = itemAccessor();
          if (!item) return "";
          const seen = item.lastSeen ? item.lastSeen.slice(0, 16).replace("T", " ") : "";
          return [item.culprit, item.status, seen].filter(Boolean).join(" · ");
        },
      }),
    ],
  });
}

function renderIssuesTab() {
  const filters = [
    { id: "unresolved", label: () => t("filterUnresolved") },
    { id: "all", label: () => t("filterAll") },
    { id: "ignored", label: () => t("filterIgnored") },
  ];
  return View({
    class: "flex-1 flex-col gap-2.5",
    children: [
      cond(
        () => !hasAuthToken(),
        () => renderSetupCard(),
        () =>
          View({
            class: "flex-1 flex-col gap-2",
            children: [
              cond(
                () => !organization(),
                () =>
                  View({
                    class: "p-3 rounded-xl bg-card border border-border",
                    children: Text({
                      class: "text-xs text-muted-foreground",
                      children: () => t("missingOrgHint"),
                    }),
                  }),
                () => null,
              ),
              // Query + Search + Poll row
              View({
                class: "flex-row items-center gap-1.5",
                children: [
                  Input({
                    class: "flex-1 h-8 px-2.5 rounded-lg border border-input bg-background text-xs text-foreground",
                    get placeholder() { return t("searchPlaceholder"); },
                    get value() { return searchQuery(); },
                    onChange: (ev) => searchQuery.set(inputText(ev)),
                    onSubmit: () => fetchIssues(),
                  }),
                  Button({
                    class: "h-8 px-3 rounded-lg bg-primary items-center justify-center",
                    onPress: () => fetchIssues(),
                    children: Text({
                      class: "text-xs font-semibold text-primary-foreground",
                      children: () => (isBusy() ? "…" : t("searchBtn")),
                    }),
                  }),
                ],
              }),
              // Status quick filter chips + Poll Now
              View({
                class: "flex-row items-center justify-between gap-1.5",
                children: [
                  View({
                    class: "flex-row items-center gap-1",
                    children: filters.map((f) =>
                      Button({
                        get class() {
                          return statusFilter() === f.id
                            ? "h-6 px-2 rounded-md bg-secondary items-center justify-center"
                            : "h-6 px-2 rounded-md bg-muted items-center justify-center";
                        },
                        onPress: () => {
                          statusFilter.set(f.id);
                          searchQuery.set(f.id === "all" ? "" : "is:" + f.id);
                          fetchIssues().catch(() => {});
                        },
                        children: Text({
                          get class() {
                            return statusFilter() === f.id
                              ? "text-[10.5px] font-semibold text-secondary-foreground"
                              : "text-[10.5px] font-medium text-muted-foreground";
                          },
                          children: f.label,
                        }),
                      }),
                    ),
                  }),
                  Button({
                    class: "h-6 px-2 rounded-md bg-muted items-center justify-center",
                    onPress: () => runPollNow(),
                    children: Text({
                      class: "text-[10.5px] font-medium text-foreground",
                      children: () => t("pollBtn"),
                    }),
                  }),
                ],
              }),
              // Scrollable Issue List
              Scroll({
                class: "flex-1",
                contentClass: "flex-col gap-1.5 pb-3",
                children: [
                  cond(
                    () => issues().length > 0,
                    () =>
                      View({
                        class: "flex-col gap-1.5",
                        children: each(
                          () => issues(),
                          (item) => issueRow(item),
                          (item) => "issue-" + item.id,
                        ),
                      }),
                    () =>
                      Text({
                        class: "text-xs text-muted-foreground py-2",
                        children: () => t("emptyIssues"),
                      }),
                  ),
                ],
              }),
            ],
          }),
      ),
    ],
  });
}

function renderDetailTab() {
  return View({
    class: "flex-1 flex-col gap-2.5",
    children: [
      cond(
        () => selectedIssue() === null,
        () =>
          View({
            class: "p-4 rounded-2xl bg-card border border-border",
            children: Text({
              class: "text-xs text-muted-foreground",
              children: () => t("emptyDetail"),
            }),
          }),
        () =>
          View({
            class: "flex-1 flex-col gap-2",
            children: [
              // Issue Summary & One-Click Actions
              View({
                class: "p-3 rounded-xl bg-card border border-border flex-col gap-2",
                children: [
                  View({
                    class: "flex-row items-center justify-between gap-2",
                    children: [
                      Text({
                        class: "text-[11px] font-semibold text-muted-foreground",
                        children: () => {
                          const i = selectedIssue();
                          return i ? (i.shortId || "#" + i.id) + " · " + i.level.toUpperCase() + " · " + i.status : "";
                        },
                      }),
                      Text({
                        class: "text-[10.5px] text-muted-foreground",
                        children: () => {
                          const i = selectedIssue();
                          return i ? t("eventsCount", { n: i.count }) + " · " + t("usersCount", { n: i.userCount }) : "";
                        },
                      }),
                    ],
                  }),
                  Text({
                    class: "text-sm font-semibold text-foreground",
                    children: () => {
                      const i = selectedIssue();
                      return i ? i.title : "";
                    },
                  }),
                  Text({
                    class: "text-[11px] text-muted-foreground",
                    children: () => {
                      const i = selectedIssue();
                      const d = selectedDetail();
                      if (!i) return "";
                      const meta = [];
                      if (i.culprit) meta.push(t("culpritPrefix") + ": " + i.culprit);
                      if (d && d.release) meta.push(t("releasePrefix") + ": " + d.release);
                      if (d && d.environment) meta.push(t("envPrefix") + ": " + d.environment);
                      return meta.join(" · ");
                    },
                  }),
                  View({
                    class: "flex-row flex-wrap items-center gap-1.5 pt-0.5",
                    children: [
                      Button({
                        class: "h-7 px-2.5 rounded-lg bg-primary items-center justify-center",
                        onPress: () => sendSelectedToAgent(),
                        children: Text({
                          class: "text-[11px] font-semibold text-primary-foreground",
                          children: () => t("sendToAgentBtn"),
                        }),
                      }),
                      Button({
                        class: "h-7 px-2.5 rounded-lg bg-secondary items-center justify-center",
                        onPress: () => {
                          const i = selectedIssue();
                          if (!i) return;
                          updateSelectedStatus(i.status === "resolved" ? "unresolved" : "resolved");
                        },
                        children: Text({
                          class: "text-[11px] font-medium text-secondary-foreground",
                          children: () => {
                            const i = selectedIssue();
                            return i && i.status === "resolved" ? t("reopenBtn") : t("resolveBtn");
                          },
                        }),
                      }),
                      Button({
                        class: "h-7 px-2 rounded-lg bg-muted items-center justify-center",
                        onPress: () => updateSelectedStatus("ignored"),
                        children: Text({
                          class: "text-[11px] font-medium text-foreground",
                          children: () => t("ignoreBtn"),
                        }),
                      }),
                      Button({
                        class: "h-7 px-2 rounded-lg bg-muted items-center justify-center",
                        onPress: () => {
                          const i = selectedIssue();
                          if (i && i.permalink && i.permalink.startsWith("https://")) {
                            host.openUrl(i.permalink);
                          }
                        },
                        children: Text({
                          class: "text-[11px] font-medium text-foreground",
                          children: () => t("openSentryBtn"),
                        }),
                      }),
                    ],
                  }),
                ],
              }),
              // Formatted Stacktrace, Tags & Breadcrumbs Reader
              Scroll({
                class: "flex-1 rounded-xl bg-card border border-border",
                contentClass: "p-3",
                children: TextView({
                  get markdown() {
                    const d = selectedDetail();
                    if (!d) return isBusy() ? "_Loading Sentry event stacktrace…_" : "_No event details loaded._";
                    return buildDetailMarkdown(d) || "_No stacktrace frames on latest event._";
                  },
                }),
              }),
              // Quick Comment Bar
              View({
                class: "flex-row items-center gap-1.5",
                children: [
                  Input({
                    class: "flex-1 h-8 px-2.5 rounded-lg border border-input bg-background text-xs text-foreground",
                    get placeholder() { return t("commentPlaceholder"); },
                    get value() { return commentDraft(); },
                    onChange: (ev) => commentDraft.set(inputText(ev)),
                    onSubmit: () => submitComment(),
                  }),
                  Button({
                    class: "h-8 px-3 rounded-lg bg-secondary items-center justify-center",
                    onPress: () => submitComment(),
                    children: Text({
                      class: "text-xs font-medium text-secondary-foreground",
                      children: () => t("commentSubmitBtn"),
                    }),
                  }),
                ],
              }),
            ],
          }),
      ),
    ],
  });
}

const TOOL_SPECS = [
  { name: "plugin__sentry-connector__list_issues", desc: "List Sentry issues by query, org, project & status" },
  { name: "plugin__sentry-connector__get_issue_events", desc: "Fetch formatted stacktrace frames, tags & breadcrumbs" },
  { name: "plugin__sentry-connector__resolve_issue", desc: "Transition issue to resolved, ignored, or unresolved" },
  { name: "plugin__sentry-connector__add_comment", desc: "Post investigation note or fix reference on an issue" },
  { name: "plugin__sentry-connector__poll_new_issues", desc: "Poll unresolved issues with KV + warm-cache dedup" },
  { name: "plugin__sentry-connector__handle_webhook", desc: "Persist verified HMAC-SHA256 Sentry alert webhooks" },
];

function renderToolsTab() {
  return Scroll({
    class: "flex-1",
    contentClass: "flex-col gap-2 pb-3",
    children: [
      Text({
        class: "text-xs font-semibold text-foreground",
        children: () => t("alertsHeading"),
      }),
      cond(
        () => webhookAlerts().length > 0,
        () =>
          View({
            class: "flex-col gap-1.5",
            children: each(
              () => webhookAlerts().slice(0, 8),
              (alert) =>
                View({
                  class: "p-2 rounded-lg bg-card border border-border flex-col gap-0.5",
                  children: [
                    Text({
                      class: "text-[11px] font-semibold text-foreground",
                      children: () => {
                        const a = alert();
                        return a.eventType + ":" + a.action + (a.shortId ? " · " + a.shortId : "");
                      },
                    }),
                    Text({
                      class: "text-[11px] text-muted-foreground",
                      children: () => alert().title,
                    }),
                  ],
                }),
              (alert) => alert.id,
            ),
          }),
        () =>
          Text({
            class: "text-xs text-muted-foreground",
            children: () => t("noAlertsYet"),
          }),
      ),
      Text({
        class: "text-xs font-semibold text-foreground pt-1",
        children: () => t("toolsHeading"),
      }),
      Text({
        class: "text-[11px] text-muted-foreground",
        children: () => t("toolsSub"),
      }),
      ...TOOL_SPECS.map((tool) =>
        View({
          class: "p-2.5 rounded-xl bg-card border border-border flex-col gap-0.5",
          children: [
            Text({
              class: "text-[11.5px] font-semibold text-foreground",
              children: tool.name,
            }),
            Text({
              class: "text-[11px] text-muted-foreground",
              children: tool.desc,
            }),
          ],
        }),
      ),
      Text({
        class: "text-xs font-semibold text-foreground pt-1",
        children: () => t("recentCallsHeading"),
      }),
      cond(
        () => toolLog().length > 0,
        () =>
          View({
            class: "flex-col gap-1.5",
            children: each(
              () => toolLog(),
              (entry) =>
                View({
                  class: "p-2 rounded-lg bg-card border border-border flex-col gap-0.5",
                  children: [
                    Text({
                      class: "text-[11px] font-semibold text-foreground",
                      children: () => entry().at + " · " + entry().toolName + " (" + entry().status + ")",
                    }),
                    Text({
                      class: "text-[11px] text-muted-foreground",
                      children: () => entry().summary,
                    }),
                  ],
                }),
              (entry) => entry.id,
            ),
          }),
        () =>
          Text({
            class: "text-xs text-muted-foreground",
            children: () => t("noCallsYet"),
          }),
      ),
    ],
  });
}

function App() {
  const tabs = [
    { id: "issues", label: () => t("tabIssues") },
    { id: "detail", label: () => t("tabDetail") },
    { id: "tools", label: () => t("tabTools") },
  ];
  return View({
    class: "size-full p-3 bg-background flex-col gap-2.5",
    children: [
      // Header Bar
      View({
        class: "flex-row items-center justify-between gap-2",
        children: [
          View({
            class: "flex-row items-center gap-2",
            children: [
              Text({
                class: "text-sm font-semibold text-foreground",
                children: () => t("appTitle"),
              }),
              statusChip(),
            ],
          }),
          Button({
            class: "h-7 px-2 rounded-lg bg-muted items-center justify-center",
            onPress: () =>
              loadSettings()
                .then(() => refreshAuthStatus())
                .then(() => { if (isReady()) fetchIssues(); }),
            children: Text({
              class: "text-[11px] font-medium text-foreground",
              children: () => t("refreshBtn"),
            }),
          }),
        ],
      }),
      // Error Banner
      cond(
        () => Boolean(statusError()),
        () =>
          View({
            class: "px-2.5 py-1.5 rounded-lg border",
            get style() {
              return {
                backgroundColor: isDarkTheme() ? "rgba(239,68,68,0.14)" : "rgba(220,38,38,0.09)",
                borderColor: "#ef4444",
              };
            },
            children: Text({
              class: "text-[11px]",
              style: { color: "#ef4444" },
              children: () => t("toastErrorPrefix") + ": " + statusError(),
            }),
          }),
        () => null,
      ),
      // Segmented Tabs
      View({
        class: "flex-row items-center gap-1 p-1 rounded-xl bg-muted",
        children: tabs.map((tab) =>
          Button({
            get class() {
              return activeTab() === tab.id
                ? "flex-1 py-1.5 rounded-lg bg-card items-center justify-center"
                : "flex-1 py-1.5 rounded-lg items-center justify-center";
            },
            onPress: () => activeTab.set(tab.id),
            children: Text({
              get class() {
                return activeTab() === tab.id
                  ? "text-xs font-semibold text-foreground"
                  : "text-xs font-medium text-muted-foreground";
              },
              children: tab.label,
            }),
          }),
        ),
      }),
      // Active Tab Content
      cond(
        () => activeTab() === "issues",
        () => renderIssuesTab(),
        () =>
          cond(
            () => activeTab() === "detail",
            () => renderDetailTab(),
            () => renderToolsTab(),
          ),
      ),
    ],
  });
}

mount(() => App());
hydrateFromHost(true).catch(() => {});

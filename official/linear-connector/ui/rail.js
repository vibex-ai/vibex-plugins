import { host, vibex } from "@vibex-ai/api";
import { mount, signal, computed, View, Text, Scroll, Button, Input, TextView } from "@vibex-ai/ui";
import { cond, each } from "nsh:rt";

// Official Vibex Linear Connector v0.1.0 — Native GPUI Right Rail Panel
// Dual auth (Linear OAuth 2.0 PKCE + Personal API Key), GraphQL issue explorer,
// inline issue creation, detail + comments reader, Send to Agent, and 7 pure-JS Agent Tools.

const LINEAR_GRAPHQL_URL = "https://api.linear.app/graphql";
const TEAM_CACHE_TTL_MS = 5 * 60 * 1000;

const KV_WEBHOOK_EVENTS_KEY = "linear:webhook_events:v1";
const KV_TOOL_LOG_KEY = "linear:tool_log:v1";
const KV_SUMMARY_KEY = "linear:ui_summary:v1";

// ---------------------------------------------------------------------------
// Localization Table (en, zh-CN, zh-TW, ja)
// ---------------------------------------------------------------------------

const STRINGS = {
  en: {
    appTitle: "Linear",
    statusOAuth: "OAuth",
    statusApiKey: "API Key",
    statusSetup: "Setup Required",
    tabIssues: "Issues",
    tabDetail: "Detail",
    tabTools: "Tools & Webhooks",
    searchPlaceholder: "Search title, description, or ENG-123…",
    teamPlaceholder: "Team (e.g. ENG)",
    searchBtn: "Search",
    refreshBtn: "Refresh",
    newIssueBtn: "+ New",
    setupTitle: "Connect Your Linear Workspace",
    setupBody: "Your Linear OAuth tokens and API keys stay strictly inside your OS Keychain and are injected only by Vibex's Rust HTTP proxy (api.linear.app/graphql).",
    setupStep1: "1. Paste a Personal API Key (lin_api_...) in Config Center → Plugins → Linear Connector → Settings.",
    setupStep2: "2. Or configure OAuth Client ID & Secret in Settings and click Connect via Linear OAuth below.",
    connectOAuthBtn: "Connect via Linear OAuth",
    recheckBtn: "Check Connection",
    createTitle: "Create Linear Issue",
    createTeamPlaceholder: "Team Key (e.g. ENG; optional if default set)",
    createTitlePlaceholder: "Issue title…",
    createDescPlaceholder: "Markdown description, acceptance criteria, or notes…",
    createSubmitBtn: "Create Issue",
    cancelBtn: "Cancel",
    emptyIssues: "No matching Linear issues found. Try clearing filters or clicking Search.",
    emptyDetail: "Select an issue from the Issues tab to inspect its description, branch name, comments, and send it to your active Agent.",
    sendToAgentBtn: "Send to Agent",
    startProgressBtn: "In Progress",
    markDoneBtn: "Done",
    openLinearBtn: "Open in Linear",
    commentPlaceholder: "Add a Markdown progress comment to this issue…",
    commentSubmitBtn: "Comment",
    branchPrefix: "Branch",
    assigneePrefix: "Assignee",
    unassigned: "Unassigned",
    webhooksHeading: "Recent Webhook Events",
    noWebhooksYet: "No inbound Linear webhook events recorded yet.",
    toolsHeading: "Pure-JS Agent Tools (Desktop + Headless Worker)",
    toolsSub: "Exposed automatically to every Agent in Vibex and backed by bg/worker.js on headless servers.",
    recentCallsHeading: "Recent Tool Invocations",
    noCallsYet: "Ask an Agent to look up a Linear ticket or commit with an issue ID to observe tool calls here.",
    toastSentAgent: "Sent Linear issue context to active Agent session",
    toastCreated: "Created Linear issue",
    toastStateUpdated: "Updated Linear issue state",
    toastCommented: "Posted comment to Linear issue",
    toastAuthOk: "Connected to Linear",
    toastAuthMissing: "Configure apiKey in Settings or connect Linear OAuth first",
    toastErrorPrefix: "Linear error",
    badgeSetup: "Linear · Setup",
    badgeReady: "Linear",
    badgeIssues: "Linear · {n}",
  },
  "zh-CN": {
    appTitle: "Linear 工单",
    statusOAuth: "OAuth 已授权",
    statusApiKey: "密钥链 API Key",
    statusSetup: "待配置凭证",
    tabIssues: "工单列表",
    tabDetail: "详情与评论",
    tabTools: "工具与事件",
    searchPlaceholder: "搜索标题、描述或工单号（如 ENG-123）…",
    teamPlaceholder: "团队（如 ENG）",
    searchBtn: "搜索",
    refreshBtn: "刷新",
    newIssueBtn: "+ 新建",
    setupTitle: "连接你的 Linear 工作区",
    setupBody: "Linear OAuth 令牌与个人 API Key 仅保存在系统密钥链中，仅由 Vibex Rust HTTP 代理在请求 api.linear.app/graphql 时注入，明文绝不进入沙箱。",
    setupStep1: "1. 前往 配置中心 → 插件 → Linear 需求与工单连接器 → 配置，粘贴个人 API Key（lin_api_...）。",
    setupStep2: "2. 或配置 OAuth Client ID/Secret 后，点击下方按钮通过浏览器完成 Linear OAuth 2.0 PKCE 授权。",
    connectOAuthBtn: "通过 OAuth 连接 Linear",
    recheckBtn: "重新检测连接",
    createTitle: "新建 Linear 工单",
    createTeamPlaceholder: "团队标识（如 ENG；已设默认团队时可留空）",
    createTitlePlaceholder: "输入工单标题…",
    createDescPlaceholder: "输入 Markdown 需求描述、验收标准或技术备注…",
    createSubmitBtn: "创建工单",
    cancelBtn: "取消",
    emptyIssues: "未找到匹配的 Linear 工单。请调整筛选条件或点击搜索。",
    emptyDetail: "在「工单列表」中选择任意工单，即可查看描述、推荐分支名与评论，或一键发送给当前 Agent。",
    sendToAgentBtn: "发给 Agent",
    startProgressBtn: "设为进行中",
    markDoneBtn: "标记完成",
    openLinearBtn: "在 Linear 打开",
    commentPlaceholder: "输入 Markdown 进展评论…",
    commentSubmitBtn: "评论",
    branchPrefix: "分支",
    assigneePrefix: "指派人",
    unassigned: "未指派",
    webhooksHeading: "近期 Webhook 事件",
    noWebhooksYet: "暂未收到入站 Linear Webhook 事件。",
    toolsHeading: "纯 JS Agent 工具（桌面端 + 后台常驻 Worker）",
    toolsSub: "已自动暴露给所有 Vibex Agent，并由 bg/worker.js 处理后台 Git 钩子与 Webhook。",
    recentCallsHeading: "近期工具调用日志",
    noCallsYet: "在会话中让 Agent 查询 Linear 工单或提交带工单号的 commit，调用记录将实时显示在此。",
    toastSentAgent: "已将 Linear 工单上下文发送到当前 Agent 会话",
    toastCreated: "已创建 Linear 工单",
    toastStateUpdated: "已更新 Linear 工单状态",
    toastCommented: "已发送评论到 Linear 工单",
    toastAuthOk: "Linear 已连接",
    toastAuthMissing: "请先在配置中心填写 apiKey 或完成 OAuth 授权",
    toastErrorPrefix: "Linear 错误",
    badgeSetup: "Linear · 待配置",
    badgeReady: "Linear",
    badgeIssues: "Linear · {n}",
  },
  "zh-TW": {
    appTitle: "Linear 工單",
    statusOAuth: "OAuth 已授權",
    statusApiKey: "鑰匙圈 API Key",
    statusSetup: "待設定憑證",
    tabIssues: "工單清單",
    tabDetail: "詳情與留言",
    tabTools: "工具與事件",
    searchPlaceholder: "搜尋標題、描述或工單號（如 ENG-123）…",
    teamPlaceholder: "團隊（如 ENG）",
    searchBtn: "搜尋",
    refreshBtn: "重新整理",
    newIssueBtn: "+ 新增",
    setupTitle: "連線你的 Linear 工作區",
    setupBody: "Linear OAuth 權杖與個人 API Key 僅保存在系統鑰匙圈中，由 Vibex Rust HTTP 代理注入標頭，明文絕不進入沙盒。",
    setupStep1: "1. 前往 設定中心 → 外掛 → Linear 需求與工單連接器 → 設定，貼上個人 API Key。",
    setupStep2: "2. 或設定 OAuth Client ID/Secret 後，點擊下方按鈕完成 OAuth 2.0 授權。",
    connectOAuthBtn: "透過 OAuth 連線 Linear",
    recheckBtn: "重新檢查連線",
    createTitle: "建立 Linear 工單",
    createTeamPlaceholder: "團隊代碼（如 ENG；已設預設值可留空）",
    createTitlePlaceholder: "輸入工單標題…",
    createDescPlaceholder: "輸入 Markdown 需求描述與驗收標準…",
    createSubmitBtn: "建立工單",
    cancelBtn: "取消",
    emptyIssues: "找不到符合的 Linear 工單。",
    emptyDetail: "在「工單清單」選擇任意項目，即可閱讀詳情與留言或一鍵傳給目前 Agent。",
    sendToAgentBtn: "傳給 Agent",
    startProgressBtn: "進行中",
    markDoneBtn: "完成",
    openLinearBtn: "在 Linear 開啟",
    commentPlaceholder: "輸入 Markdown 進展留言…",
    commentSubmitBtn: "留言",
    branchPrefix: "分支",
    assigneePrefix: "指派人",
    unassigned: "未指派",
    webhooksHeading: "近期 Webhook 事件",
    noWebhooksYet: "尚未收到入站 Linear Webhook 事件。",
    toolsHeading: "純 JS Agent 工具（桌面端 + 背景 Worker）",
    toolsSub: "自動暴露給所有 Vibex Agent 並支援無介面背景執行。",
    recentCallsHeading: "近期工具呼叫紀錄",
    noCallsYet: "讓 Agent 查詢 Linear 工單即可在此查看即時呼叫紀錄。",
    toastSentAgent: "已將 Linear 工單內容傳送至目前 Agent 會話",
    toastCreated: "已建立 Linear 工單",
    toastStateUpdated: "已更新 Linear 工單狀態",
    toastCommented: "已張貼留言至 Linear 工單",
    toastAuthOk: "Linear 已連線",
    toastAuthMissing: "請先填寫 apiKey 或完成 OAuth 授權",
    toastErrorPrefix: "Linear 錯誤",
    badgeSetup: "Linear · 待設定",
    badgeReady: "Linear",
    badgeIssues: "Linear · {n}",
  },
  ja: {
    appTitle: "Linear",
    statusOAuth: "OAuth 連携",
    statusApiKey: "API キー",
    statusSetup: "未設定",
    tabIssues: "Issue一覧",
    tabDetail: "詳細",
    tabTools: "ツール・履歴",
    searchPlaceholder: "タイトル・説明または ENG-123 を検索…",
    teamPlaceholder: "チーム（例: ENG）",
    searchBtn: "検索",
    refreshBtn: "更新",
    newIssueBtn: "+ 新規",
    setupTitle: "Linear ワークスペースを接続",
    setupBody: "OAuth トークンと個人 API キーは OS キーチェーンにのみ保管され、Vibex ホスト HTTP プロキシ経由で注入されます。",
    setupStep1: "1. 設定センター → プラグイン → Linear コネクタ → 設定で個人 API キーを保存。",
    setupStep2: "2. または OAuth Client ID/Secret を設定後、下のボタンから OAuth 2.0 認証を実行。",
    connectOAuthBtn: "Linear OAuth で接続",
    recheckBtn: "接続を再確認",
    createTitle: "Linear Issue を作成",
    createTeamPlaceholder: "チームキー（例: ENG・既定値があれば空欄可）",
    createTitlePlaceholder: "Issue タイトル…",
    createDescPlaceholder: "Markdown 形式の説明や受け入れ条件…",
    createSubmitBtn: "作成",
    cancelBtn: "キャンセル",
    emptyIssues: "一致する Linear Issue が見つかりません。",
    emptyDetail: "一覧から Issue を選択すると詳細・コメントを表示し、Agent に送信できます。",
    sendToAgentBtn: "Agent に送信",
    startProgressBtn: "進行中",
    markDoneBtn: "完了",
    openLinearBtn: "Linear で開く",
    commentPlaceholder: "進捗コメント（Markdown）を入力…",
    commentSubmitBtn: "送信",
    branchPrefix: "ブランチ",
    assigneePrefix: "担当者",
    unassigned: "未割り当て",
    webhooksHeading: "最近の Webhook イベント",
    noWebhooksYet: "受信した Linear Webhook イベントはまだありません。",
    toolsHeading: "純 JS Agent ツール（Desktop + バックグラウンド Worker）",
    toolsSub: "すべての Vibex Agent から自動的に利用できます。",
    recentCallsHeading: "最近のツール実行履歴",
    noCallsYet: "Agent に Linear Issue 取得を依頼すると履歴が表示されます。",
    toastSentAgent: "Linear Issue をアクティブな Agent に送信しました",
    toastCreated: "Linear Issue を作成しました",
    toastStateUpdated: "Linear Issue のステータスを更新しました",
    toastCommented: "Linear Issue にコメントを投稿しました",
    toastAuthOk: "Linear に接続しました",
    toastAuthMissing: "設定で apiKey を保存するか Linear OAuth 接続を行ってください",
    toastErrorPrefix: "Linear エラー",
    badgeSetup: "Linear · 未設定",
    badgeReady: "Linear",
    badgeIssues: "Linear · {n}",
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
// GraphQL Documents
// ---------------------------------------------------------------------------

const QUERY_LIST_TEAMS = `
query ListTeams {
  teams(first: 50) {
    nodes {
      id
      key
      name
      states {
        nodes { id name type }
      }
    }
  }
}
`;

const QUERY_LIST_ISSUES = `
query ListIssues($first: Int!, $filter: IssueFilter) {
  issues(first: $first, filter: $filter, orderBy: updatedAt) {
    nodes {
      id identifier title priority priorityLabel url branchName updatedAt
      state { id name type color }
      team { id key name }
      assignee { id name displayName }
      labels { nodes { id name color } }
    }
  }
}
`;

const QUERY_GET_ISSUE = `
query GetIssue($id: String!) {
  issue(id: $id) {
    id identifier title description priority priorityLabel url branchName createdAt updatedAt
    state { id name type color }
    team { id key name }
    assignee { id name displayName email }
    labels { nodes { id name color } }
    comments(first: 25) {
      nodes {
        id body createdAt
        user { id name displayName }
      }
    }
  }
}
`;

const MUTATION_CREATE_ISSUE = `
mutation CreateIssue($input: IssueCreateInput!) {
  issueCreate(input: $input) {
    success
    issue {
      id identifier title description priority priorityLabel url branchName updatedAt
      state { id name type color }
      team { id key name }
      assignee { id name displayName }
      labels { nodes { id name color } }
    }
  }
}
`;

const MUTATION_UPDATE_ISSUE_STATE = `
mutation UpdateIssueState($id: String!, $stateId: String!) {
  issueUpdate(id: $id, input: { stateId: $stateId }) {
    success
    issue {
      id identifier title url
      state { id name type color }
      team { id key name }
    }
  }
}
`;

const MUTATION_ADD_COMMENT = `
mutation AddComment($issueId: String!, $body: String!) {
  commentCreate(input: { issueId: $issueId, body: $body }) {
    success
    comment {
      id body createdAt
      user { id name displayName }
    }
  }
}
`;

// ---------------------------------------------------------------------------
// Reactive Signals & Team Cache
// ---------------------------------------------------------------------------

const activeLocale = signal("en");
const isDarkTheme = signal(true);
const activeTab = signal("issues");
const workspaceName = signal("");

const oauthConnected = signal(false);
const hasApiKey = signal(false);
const defaultTeamKey = signal("");
const autoCommentOnCommit = signal(false);
const showStatusBadge = signal(true);

const searchQuery = signal("");
const teamFilter = signal("");
const isBusy = signal(false);
const statusError = signal("");

const issues = signal([]);
const selectedIssue = signal(null);
const createMode = signal(false);
const draftTeamKey = signal("");
const draftTitle = signal("");
const draftDesc = signal("");
const draftPriority = signal(3);
const commentDraft = signal("");

const webhookEvents = signal([]);
const toolLog = signal([]);

const teamCache = {
  fetchedAtMs: 0,
  teams: [],
  byKey: new Map(),
  byId: new Map(),
};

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

const isConnected = computed(() => oauthConnected() || hasApiKey());

// ---------------------------------------------------------------------------
// Linear GraphQL Client (Dual Auth: OAuth Bearer OR Personal API Key)
// ---------------------------------------------------------------------------

async function loadSettings() {
  try {
    const res = await vibex.app.settings();
    const values = (res && res.values) || {};
    const team = String(values.defaultTeamKey || "").trim().toUpperCase();
    defaultTeamKey.set(team);
    if (!teamFilter() && team) teamFilter.set(team);
    autoCommentOnCommit.set(Boolean(values.autoCommentOnCommit));
    if (typeof values.showStatusBadge === "boolean") {
      showStatusBadge.set(values.showStatusBadge);
    }
  } catch {
    // Keep defaults
  }
}

async function refreshAuthStatus() {
  const [oauthRes, secRes] = await Promise.allSettled([
    vibex.auth.status(),
    vibex.secrets.has("apiKey"),
  ]);
  if (oauthRes.status === "fulfilled" && oauthRes.value) {
    oauthConnected.set(Boolean(oauthRes.value.connected));
  }
  if (secRes.status === "fulfilled" && secRes.value) {
    hasApiKey.set(Boolean(secRes.value.configured || secRes.value.has));
  }
  pushStatusBadge().catch(() => {});
}

async function linearGraphql(query, variables) {
  if (!isConnected()) {
    await refreshAuthStatus();
    if (!isConnected()) throw new Error(t("toastAuthMissing"));
  }
  const authHeader = oauthConnected()
    ? "Bearer ${oauth:access_token}"
    : "${secret:apiKey}";
  const res = await vibex.http.request({
    method: "POST",
    url: LINEAR_GRAPHQL_URL,
    headers: {
      Authorization: authHeader,
      "Content-Type": "application/json",
    },
    body: {
      query,
      variables: variables || {},
    },
  });
  if (!res || !res.ok) {
    const detail =
      (res && res.json && Array.isArray(res.json.errors) && res.json.errors[0] && res.json.errors[0].message) ||
      (res && res.body ? String(res.body).slice(0, 220) : "HTTP " + (res ? res.status : "error"));
    throw new Error("HTTP " + (res ? res.status : "err") + ": " + detail);
  }
  const payload = res.json !== undefined && res.json !== null ? res.json : safeJsonParse(res.body) || {};
  if (Array.isArray(payload.errors) && payload.errors.length > 0) {
    throw new Error(payload.errors.map((e) => (e && e.message ? String(e.message) : "GraphQL error")).join("; "));
  }
  return payload.data || {};
}

async function getTeamsCached(forceRefresh) {
  const now = Date.now();
  if (!forceRefresh && teamCache.teams.length > 0 && now - teamCache.fetchedAtMs < TEAM_CACHE_TTL_MS) {
    return teamCache.teams;
  }
  const data = await linearGraphql(QUERY_LIST_TEAMS, {});
  const rawTeams = data && data.teams && Array.isArray(data.teams.nodes) ? data.teams.nodes : [];
  const teams = rawTeams.map((team) => ({
    id: String(team.id || ""),
    key: String(team.key || "").toUpperCase(),
    name: String(team.name || ""),
    states:
      team.states && Array.isArray(team.states.nodes)
        ? team.states.nodes.map((s) => ({
            id: String(s.id || ""),
            name: String(s.name || ""),
            type: String(s.type || ""),
          }))
        : [],
  }));
  teamCache.fetchedAtMs = now;
  teamCache.teams = teams;
  teamCache.byKey = new Map();
  teamCache.byId = new Map();
  for (const team of teams) {
    teamCache.byKey.set(team.key, team);
    teamCache.byId.set(team.id, team);
  }
  return teams;
}

function priorityName(p) {
  const n = Number(p);
  if (n === 1) return "Urgent";
  if (n === 2) return "High";
  if (n === 3) return "Medium";
  if (n === 4) return "Low";
  return "No priority";
}

function summarizeIssue(node) {
  const item = node && typeof node === "object" ? node : {};
  const state = item.state && typeof item.state === "object" ? item.state : {};
  const team = item.team && typeof item.team === "object" ? item.team : {};
  const assignee = item.assignee && typeof item.assignee === "object" ? item.assignee : null;
  const labelNodes = item.labels && Array.isArray(item.labels.nodes) ? item.labels.nodes : [];
  const commentNodes = item.comments && Array.isArray(item.comments.nodes) ? item.comments.nodes : [];
  return {
    id: String(item.id || ""),
    identifier: String(item.identifier || ""),
    title: String(item.title || "Untitled Issue"),
    description: typeof item.description === "string" ? item.description : "",
    priority: typeof item.priority === "number" ? item.priority : 0,
    priorityLabel: String(item.priorityLabel || priorityName(item.priority)),
    url: String(item.url || ""),
    branchName: String(item.branchName || ""),
    createdAt: String(item.createdAt || ""),
    updatedAt: String(item.updatedAt || ""),
    stateId: String(state.id || ""),
    stateName: String(state.name || ""),
    stateType: String(state.type || ""),
    stateColor: String(state.color || ""),
    teamId: String(team.id || ""),
    teamKey: String(team.key || ""),
    teamName: String(team.name || ""),
    assigneeName: assignee ? String(assignee.displayName || assignee.name || "") : "",
    labels: labelNodes.map((l) => String(l.name || "")).filter(Boolean),
    comments: commentNodes.map((c) => ({
      id: String(c.id || ""),
      body: String(c.body || ""),
      createdAt: String(c.createdAt || ""),
      author: c.user ? String(c.user.displayName || c.user.name || "Unknown") : "Unknown",
    })),
  };
}

function parseIssueIdentifier(raw) {
  const m = /^([A-Za-z]{2,10})-(\d+)$/.exec(String(raw || "").trim());
  if (!m) return null;
  return { teamKey: m[1].toUpperCase(), number: Number(m[2]) };
}

function extractLinearIdentifiers(text) {
  const matches = String(text || "").match(/\b[A-Z]{2,10}-\d+\b/g) || [];
  const seen = new Set();
  const unique = [];
  for (const id of matches) {
    if (!seen.has(id)) {
      seen.add(id);
      unique.push(id);
    }
  }
  return unique.slice(0, 6);
}

function buildIssueMarkdown(issue) {
  if (!issue) return "";
  const lines = [];
  lines.push(issue.description ? issue.description : "_No description provided._");
  if (Array.isArray(issue.labels) && issue.labels.length > 0) {
    lines.push("### Labels\n" + issue.labels.map((l) => "`" + l + "`").join("  "));
  }
  if (Array.isArray(issue.comments) && issue.comments.length > 0) {
    lines.push("### Comments (" + issue.comments.length + ")");
    for (const c of issue.comments) {
      const ts = c.createdAt ? c.createdAt.slice(0, 16).replace("T", " ") : "";
      lines.push("**" + c.author + "**" + (ts ? " · " + ts : "") + "\n\n" + c.body);
    }
  }
  return lines.join("\n\n");
}

// ---------------------------------------------------------------------------
// Core Operations (Shared by UI AND Pure-JS Agent Tools)
// ---------------------------------------------------------------------------

async function listIssuesOp(args) {
  const limit = clampInt(args && args.limit, 1, 50, 20);
  const queryText = String((args && args.query) || "").trim();
  const teamKey = String((args && args.teamKey) || defaultTeamKey() || "").trim().toUpperCase();
  const stateName = String((args && args.stateName) || "").trim();
  const assigneeOnly = Boolean(args && args.assigneeOnly);

  const filter = {};
  if (teamKey) filter.team = { key: { eqIgnoreCase: teamKey } };
  if (stateName) filter.state = { name: { eqIgnoreCase: stateName } };
  if (assigneeOnly) filter.assignee = { isMe: { eq: true } };
  if (queryText) {
    const parsedId = parseIssueIdentifier(queryText);
    if (parsedId) {
      filter.team = { key: { eqIgnoreCase: parsedId.teamKey } };
      filter.number = { eq: parsedId.number };
    } else {
      filter.or = [
        { title: { containsIgnoreCase: queryText } },
        { description: { containsIgnoreCase: queryText } },
      ];
    }
  }
  const variables = { first: limit };
  if (Object.keys(filter).length > 0) variables.filter = filter;
  const data = await linearGraphql(QUERY_LIST_ISSUES, variables);
  const nodes = data && data.issues && Array.isArray(data.issues.nodes) ? data.issues.nodes : [];
  const list = nodes.map(summarizeIssue);
  return { teamKey: teamKey || null, count: list.length, issues: list };
}

async function getIssueOp(args) {
  const identifierOrId = String((args && args.identifierOrId) || "").trim();
  if (!identifierOrId) throw new Error("identifierOrId is required");
  const data = await linearGraphql(QUERY_GET_ISSUE, { id: identifierOrId });
  if (!data || !data.issue) throw new Error("Linear issue not found: " + identifierOrId);
  return summarizeIssue(data.issue);
}

async function createIssueOp(args) {
  const title = String((args && args.title) || "").trim();
  if (!title) throw new Error("title is required");
  const requestedTeamKey = String((args && args.teamKey) || defaultTeamKey() || "").trim().toUpperCase();
  const teams = await getTeamsCached(false);
  let targetTeam = requestedTeamKey ? teamCache.byKey.get(requestedTeamKey) : teams[0];
  if (!targetTeam && requestedTeamKey) {
    await getTeamsCached(true);
    targetTeam = teamCache.byKey.get(requestedTeamKey);
  }
  if (!targetTeam) {
    throw new Error(requestedTeamKey ? "Linear team not found: " + requestedTeamKey : "No Linear teams available.");
  }
  const input = { teamId: targetTeam.id, title };
  if (typeof args.description === "string" && args.description.trim()) {
    input.description = args.description.trim();
  }
  if (args.priority !== undefined && args.priority !== null) {
    input.priority = clampInt(args.priority, 0, 4, 0);
  }
  const data = await linearGraphql(MUTATION_CREATE_ISSUE, { input });
  const payload = data && data.issueCreate;
  if (!payload || !payload.success || !payload.issue) {
    throw new Error("Linear issueCreate mutation failed");
  }
  return summarizeIssue(payload.issue);
}

async function updateIssueStateOp(args) {
  const identifierOrId = String((args && args.identifierOrId) || "").trim();
  const stateName = String((args && args.stateName) || "").trim();
  if (!identifierOrId) throw new Error("identifierOrId is required");
  if (!stateName) throw new Error("stateName is required");
  const issue = await getIssueOp({ identifierOrId });
  await getTeamsCached(false);
  let team = teamCache.byId.get(issue.teamId) || teamCache.byKey.get(issue.teamKey.toUpperCase());
  if (!team) {
    await getTeamsCached(true);
    team = teamCache.byId.get(issue.teamId) || teamCache.byKey.get(issue.teamKey.toUpperCase());
  }
  if (!team) throw new Error("Could not resolve workflow states for team " + (issue.teamKey || issue.teamId));
  const targetLc = stateName.toLowerCase();
  const match =
    team.states.find((s) => s.name.toLowerCase() === targetLc) ||
    team.states.find((s) => s.name.toLowerCase().includes(targetLc));
  if (!match) {
    throw new Error("State '" + stateName + "' not found. Available: " + team.states.map((s) => s.name).join(", "));
  }
  const data = await linearGraphql(MUTATION_UPDATE_ISSUE_STATE, { id: issue.id, stateId: match.id });
  const payload = data && data.issueUpdate;
  if (!payload || !payload.success || !payload.issue) {
    throw new Error("Linear issueUpdate mutation failed");
  }
  const updated = summarizeIssue(payload.issue);
  issues.set(issues().map((i) => (i.id === updated.id ? { ...i, stateName: updated.stateName, stateId: updated.stateId, stateType: updated.stateType } : i)));
  if (selectedIssue() && selectedIssue().id === updated.id) {
    selectedIssue.set({ ...selectedIssue(), stateName: updated.stateName, stateId: updated.stateId, stateType: updated.stateType });
  }
  return { ok: true, issue: updated, previousState: issue.stateName, newState: match.name };
}

async function addCommentOp(args) {
  const identifierOrId = String((args && args.identifierOrId) || "").trim();
  const body = String((args && args.body) || "").trim();
  if (!identifierOrId) throw new Error("identifierOrId is required");
  if (!body) throw new Error("body is required");
  const issue = await getIssueOp({ identifierOrId });
  const data = await linearGraphql(MUTATION_ADD_COMMENT, { issueId: issue.id, body });
  const payload = data && data.commentCreate;
  if (!payload || !payload.success || !payload.comment) {
    throw new Error("Linear commentCreate mutation failed");
  }
  return {
    ok: true,
    issueId: issue.id,
    identifier: issue.identifier,
    commentId: String(payload.comment.id || ""),
    createdAt: String(payload.comment.createdAt || new Date().toISOString()),
  };
}

async function onGitCommitOp(args) {
  const nested = args && args.payload && typeof args.payload === "object" ? args.payload : {};
  const message = String(
    (args && args.message) ?? nested.message ?? nested.commitMessage ?? nested.summary ?? "",
  ).trim();
  const commitHash = String(
    (args && args.commitHash) ?? nested.commitHash ?? nested.hash ?? nested.sha ?? "",
  ).trim();
  const branch = String((args && args.branch) ?? nested.branch ?? nested.ref ?? "").trim();

  const matchedIdentifiers = extractLinearIdentifiers(message);
  if (matchedIdentifiers.length === 0 || !autoCommentOnCommit()) {
    return {
      matchedIdentifiers,
      autoCommentEnabled: autoCommentOnCommit(),
      postedComments: [],
    };
  }
  const shortHash = commitHash ? commitHash.slice(0, 8) : "commit";
  const firstLine = message.split("\n")[0].slice(0, 180);
  const commentBody =
    "Commit `" + shortHash + "`" + (branch ? " on branch `" + branch + "`" : "") + ":\n\n> " + firstLine;

  const postedComments = [];
  const failures = [];
  for (const identifier of matchedIdentifiers) {
    try {
      const posted = await addCommentOp({ identifierOrId: identifier, body: commentBody });
      postedComments.push(posted);
    } catch (err) {
      failures.push({ identifier, error: err && err.message ? err.message : String(err) });
    }
  }
  return { matchedIdentifiers, autoCommentEnabled: true, postedComments, failures };
}

async function handleWebhookOp(args) {
  const payloadObj =
    (args && args.json && typeof args.json === "object" ? args.json : null) ||
    safeJsonParse(args && args.bodyText) ||
    (args && typeof args === "object" ? args : {});
  const data = payloadObj && typeof payloadObj.data === "object" && payloadObj.data ? payloadObj.data : {};
  const eventRecord = {
    id: String((args && args.deliveryId) || "lwh-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6)),
    receivedAt: new Date(Number((args && args.receivedAtMs) || Date.now())).toISOString(),
    eventType: String((args && args.eventType) || payloadObj.type || "Issue"),
    action: String(payloadObj.action || "update"),
    issueId: String(data.issueId || data.id || ""),
    identifier: String(data.identifier || (data.issue && data.issue.identifier) || ""),
    title: String(data.title || (data.issue && data.issue.title) || data.body || "Linear Webhook Event").slice(0, 180),
    stateName: String((data.state && data.state.name) || ""),
    url: String(payloadObj.url || data.url || ""),
  };
  const nextEvents = [eventRecord, ...webhookEvents().filter((e) => e && e.id !== eventRecord.id)].slice(0, 30);
  webhookEvents.set(nextEvents);
  try {
    await vibex.storage.set(KV_WEBHOOK_EVENTS_KEY, nextEvents);
  } catch {
    // Non-fatal
  }
  persistUiSummary().catch(() => {});
  return { accepted: true, event: eventRecord, storedEventsCount: nextEvents.length };
}

// ---------------------------------------------------------------------------
// Pure-JS Agent Tool Handler (Mounted View Parity with bg/worker.js)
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
    } else if (toolName === "get_issue") {
      result = await getIssueOp(args);
      await recordToolInvocation(toolName, "ok", result.identifier + " " + result.title);
    } else if (toolName === "create_issue") {
      result = await createIssueOp(args);
      await recordToolInvocation(toolName, "ok", "Created " + result.identifier);
    } else if (toolName === "update_issue_state") {
      result = await updateIssueStateOp(args);
      await recordToolInvocation(toolName, "ok", result.issue.identifier + " -> " + result.newState);
    } else if (toolName === "add_comment") {
      result = await addCommentOp(args);
      await recordToolInvocation(toolName, "ok", "Commented on " + result.identifier);
    } else if (toolName === "on_git_commit") {
      result = await onGitCommitOp(args);
      await recordToolInvocation(
        toolName,
        "ok",
        "IDs: " + (result.matchedIdentifiers.join(", ") || "none"),
      );
    } else if (toolName === "handle_webhook") {
      result = await handleWebhookOp(args);
      await recordToolInvocation(toolName, "ok", result.event.eventType + ":" + result.event.action);
    } else {
      throw new Error("Unsupported Linear tool: " + toolName);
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
  try {
    await vibex.storage.set(KV_SUMMARY_KEY, {
      issueCount: issues().length,
      webhookCount: webhookEvents().length,
      defaultTeamKey: defaultTeamKey(),
      authMode: oauthConnected() ? "oauth" : hasApiKey() ? "api_key" : "none",
      updatedAt: new Date().toISOString(),
    });
  } catch {
    // Non-fatal
  }
  pushStatusBadge().catch(() => {});
}

async function pushStatusBadge() {
  let text = "";
  let tooltip = "Linear Connector";
  if (showStatusBadge()) {
    if (!isConnected()) {
      text = t("badgeSetup");
      tooltip = t("setupTitle");
    } else {
      const count = issues().length;
      text = count > 0 ? t("badgeIssues", { n: count }) : t("badgeReady");
      tooltip =
        (defaultTeamKey() ? "Team " + defaultTeamKey() : "Linear") +
        " · " + count + " issues";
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
  if (!isConnected()) return;
  isBusy.set(true);
  try {
    const res = await listIssuesOp({
      query: searchQuery(),
      teamKey: teamFilter(),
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
  activeTab.set("detail");
  statusError.set("");
  isBusy.set(true);
  try {
    const full = await getIssueOp({ identifierOrId: item.identifier || item.id });
    selectedIssue.set(full);
  } catch (err) {
    statusError.set(err && err.message ? err.message : String(err));
  } finally {
    isBusy.set(false);
  }
}

async function submitCreateIssue() {
  statusError.set("");
  isBusy.set(true);
  try {
    const created = await createIssueOp({
      teamKey: draftTeamKey() || teamFilter() || defaultTeamKey(),
      title: draftTitle(),
      description: draftDesc(),
      priority: draftPriority(),
    });
    createMode.set(false);
    draftTitle.set("");
    draftDesc.set("");
    await vibex.ui.toast({
      title: t("appTitle"),
      message: t("toastCreated") + ": " + created.identifier,
      level: "success",
    });
    await openIssue(created);
    await fetchIssues();
  } catch (err) {
    statusError.set(err && err.message ? err.message : String(err));
  } finally {
    isBusy.set(false);
  }
}

async function sendSelectedToAgent() {
  const issue = selectedIssue();
  if (!issue) return;
  const lines = [
    "Please help implement Linear issue **" + issue.identifier + "**: " + issue.title +
      (workspaceName() ? " (workspace `" + workspaceName() + "`)" : ""),
    "",
    "- **State**: " + (issue.stateName || "Unknown"),
    "- **Priority**: " + issue.priorityLabel,
    issue.teamKey ? "- **Team**: " + issue.teamKey + (issue.teamName ? " (" + issue.teamName + ")" : "") : "",
    issue.branchName ? "- **Suggested Git Branch**: `" + issue.branchName + "`" : "",
    issue.url ? "- **Linear URL**: " + issue.url : "",
    "",
    buildIssueMarkdown(issue),
  ].filter((l) => l !== "");
  try {
    await vibex.agent.sendMessage({ text: lines.join("\n").slice(0, 7500) });
    await vibex.ui.toast({
      title: t("appTitle"),
      message: t("toastSentAgent"),
      level: "success",
    });
  } catch (err) {
    statusError.set(err && err.message ? err.message : String(err));
  }
}

async function transitionSelectedState(targetState) {
  const issue = selectedIssue();
  if (!issue) return;
  statusError.set("");
  isBusy.set(true);
  try {
    const res = await updateIssueStateOp({
      identifierOrId: issue.identifier || issue.id,
      stateName: targetState,
    });
    await vibex.ui.toast({
      title: t("appTitle"),
      message: t("toastStateUpdated") + ": " + res.newState,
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
  const body = commentDraft().trim();
  if (!issue || !body) return;
  statusError.set("");
  isBusy.set(true);
  try {
    await addCommentOp({ identifierOrId: issue.identifier || issue.id, body });
    commentDraft.set("");
    await vibex.ui.toast({
      title: t("appTitle"),
      message: t("toastCommented"),
      level: "success",
    });
    await openIssue(issue);
  } catch (err) {
    statusError.set(err && err.message ? err.message : String(err));
  } finally {
    isBusy.set(false);
  }
}

async function connectOAuth() {
  statusError.set("");
  isBusy.set(true);
  try {
    await vibex.auth.connect();
    await refreshAuthStatus();
    await vibex.ui.toast({
      title: t("appTitle"),
      message: t("toastAuthOk"),
      level: "success",
    });
    if (isConnected()) await fetchIssues();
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

  const [whRes, logRes] = await Promise.allSettled([
    vibex.storage.get(KV_WEBHOOK_EVENTS_KEY),
    vibex.storage.get(KV_TOOL_LOG_KEY),
  ]);
  if (whRes.status === "fulfilled" && Array.isArray(whRes.value)) {
    webhookEvents.set(whRes.value);
  }
  if (logRes.status === "fulfilled" && Array.isArray(logRes.value)) {
    toolLog.set(logRes.value);
  }

  if (initialBoot) {
    await loadSettings();
    await refreshAuthStatus();
    if (isConnected()) fetchIssues().catch(() => {});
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
  if (cmd === "linear.refresh") {
    loadSettings().then(() => refreshAuthStatus()).then(() => fetchIssues()).catch(() => {});
  } else if (cmd === "linear.create-issue") {
    activeTab.set("issues");
    createMode.set(true);
  } else if (cmd === "linear.send-to-agent") {
    sendSelectedToAgent().catch(() => {});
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
    if (isConnected()) fetchIssues().catch(() => {});
  }).catch(() => {});
});

host.on("visibility", (state) => {
  if (state !== "hidden") hydrateFromHost(false).catch(() => {});
});

// ---------------------------------------------------------------------------
// Native GPUI UI Components
// ---------------------------------------------------------------------------

function priorityColor(priority) {
  const n = Number(priority);
  if (n === 1) return "#ef4444";
  if (n === 2) return "#f97316";
  if (n === 3) return "#eab308";
  if (n === 4) return "#6366f1";
  return "#64748b";
}

function statusChip() {
  return View({
    class: "px-2 py-0.5 rounded-full flex-row items-center gap-1",
    get style() {
      const ok = isConnected();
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
        return { color: isConnected() ? "#10b981" : "#f59e0b" };
      },
      children: () =>
        oauthConnected()
          ? t("statusOAuth")
          : hasApiKey()
            ? t("statusApiKey")
            : t("statusSetup"),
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
        class: "flex-row flex-wrap items-center gap-2 pt-1",
        children: [
          Button({
            class: "h-8 px-3 rounded-lg bg-primary items-center justify-center",
            onPress: () => connectOAuth(),
            children: Text({
              class: "text-xs font-semibold text-primary-foreground",
              children: () => t("connectOAuthBtn"),
            }),
          }),
          Button({
            class: "h-8 px-3 rounded-lg bg-secondary items-center justify-center",
            onPress: () =>
              loadSettings()
                .then(() => refreshAuthStatus())
                .then(() => { if (isConnected()) fetchIssues(); }),
            children: Text({
              class: "text-xs font-medium text-secondary-foreground",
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
          ? dark ? "rgba(99,102,241,0.16)" : "rgba(79,70,229,0.09)"
          : undefined,
        borderColor: sel ? "#6366f1" : undefined,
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
              Text({
                class: "text-[11px] font-semibold text-foreground",
                children: () => {
                  const item = itemAccessor();
                  return item ? item.identifier : "";
                },
              }),
              View({
                class: "px-1.5 py-0.5 rounded-md bg-muted",
                children: Text({
                  class: "text-[10px] font-medium text-muted-foreground",
                  children: () => {
                    const item = itemAccessor();
                    return item ? (item.stateName || "Backlog") : "";
                  },
                }),
              }),
            ],
          }),
          Text({
            class: "text-[10.5px] font-semibold",
            get style() {
              const item = itemAccessor();
              return { color: priorityColor(item && item.priority) };
            },
            children: () => {
              const item = itemAccessor();
              return item ? item.priorityLabel : "";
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
          const parts = [];
          if (item.teamKey) parts.push(item.teamKey);
          parts.push(item.assigneeName || t("unassigned"));
          if (item.updatedAt) parts.push(item.updatedAt.slice(0, 10));
          return parts.join(" · ");
        },
      }),
    ],
  });
}

function renderCreateForm() {
  const priorities = [
    { val: 1, label: "P1" },
    { val: 2, label: "P2" },
    { val: 3, label: "P3" },
    { val: 4, label: "P4" },
    { val: 0, label: "None" },
  ];
  return View({
    class: "p-3 rounded-xl bg-card border border-border flex-col gap-2",
    children: [
      Text({
        class: "text-xs font-semibold text-foreground",
        children: () => t("createTitle"),
      }),
      Input({
        class: "h-8 px-2.5 rounded-lg border border-input bg-background text-xs text-foreground",
        get placeholder() { return t("createTeamPlaceholder"); },
        get value() { return draftTeamKey(); },
        onChange: (ev) => draftTeamKey.set(inputText(ev).toUpperCase()),
      }),
      Input({
        class: "h-8 px-2.5 rounded-lg border border-input bg-background text-xs text-foreground",
        get placeholder() { return t("createTitlePlaceholder"); },
        get value() { return draftTitle(); },
        onChange: (ev) => draftTitle.set(inputText(ev)),
      }),
      View({
        class: "flex-row items-center gap-1",
        children: priorities.map((p) =>
          Button({
            get class() {
              return draftPriority() === p.val
                ? "h-6 px-2 rounded-md bg-primary items-center justify-center"
                : "h-6 px-2 rounded-md bg-muted items-center justify-center";
            },
            onPress: () => draftPriority.set(p.val),
            children: Text({
              get class() {
                return draftPriority() === p.val
                  ? "text-[10.5px] font-semibold text-primary-foreground"
                  : "text-[10.5px] font-medium text-muted-foreground";
              },
              children: p.label,
            }),
          }),
        ),
      }),
      Input({
        multiline: true,
        class: "w-full min-h-[76px] p-2 rounded-lg border border-input bg-background text-xs text-foreground",
        get placeholder() { return t("createDescPlaceholder"); },
        get value() { return draftDesc(); },
        onChange: (ev) => draftDesc.set(inputText(ev)),
      }),
      View({
        class: "flex-row items-center gap-2",
        children: [
          Button({
            class: "h-8 px-3 rounded-lg bg-primary items-center justify-center",
            onPress: () => submitCreateIssue(),
            children: Text({
              class: "text-xs font-semibold text-primary-foreground",
              children: () => t("createSubmitBtn"),
            }),
          }),
          Button({
            class: "h-8 px-2.5 rounded-lg bg-muted items-center justify-center",
            onPress: () => createMode.set(false),
            children: Text({
              class: "text-xs font-medium text-muted-foreground",
              children: () => t("cancelBtn"),
            }),
          }),
        ],
      }),
    ],
  });
}

function renderIssuesTab() {
  return View({
    class: "flex-1 flex-col gap-2.5",
    children: [
      cond(
        () => !isConnected(),
        () => renderSetupCard(),
        () =>
          View({
            class: "flex-1 flex-col gap-2",
            children: [
              // Search + Team filter + New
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
              View({
                class: "flex-row items-center gap-1.5",
                children: [
                  Input({
                    class: "flex-1 h-7 px-2 rounded-lg border border-input bg-background text-[11px] text-foreground",
                    get placeholder() { return t("teamPlaceholder"); },
                    get value() { return teamFilter(); },
                    onChange: (ev) => teamFilter.set(inputText(ev).toUpperCase()),
                    onSubmit: () => fetchIssues(),
                  }),
                  Button({
                    class: "h-7 px-2.5 rounded-lg bg-secondary items-center justify-center",
                    onPress: () => createMode.set(!createMode()),
                    children: Text({
                      class: "text-[11px] font-medium text-secondary-foreground",
                      children: () => t("newIssueBtn"),
                    }),
                  }),
                ],
              }),
              cond(
                () => createMode(),
                () => renderCreateForm(),
                () => null,
              ),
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
                          (item) => "lin-" + item.id,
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
                          return i ? i.identifier + " · " + (i.stateName || "Backlog") : "";
                        },
                      }),
                      Text({
                        class: "text-[11px] font-semibold",
                        get style() {
                          const i = selectedIssue();
                          return { color: priorityColor(i && i.priority) };
                        },
                        children: () => {
                          const i = selectedIssue();
                          return i ? i.priorityLabel : "";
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
                      if (!i) return "";
                      const parts = [t("assigneePrefix") + ": " + (i.assigneeName || t("unassigned"))];
                      if (i.branchName) parts.push(t("branchPrefix") + ": " + i.branchName);
                      return parts.join(" · ");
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
                        class: "h-7 px-2 rounded-lg bg-secondary items-center justify-center",
                        onPress: () => transitionSelectedState("In Progress"),
                        children: Text({
                          class: "text-[11px] font-medium text-secondary-foreground",
                          children: () => t("startProgressBtn"),
                        }),
                      }),
                      Button({
                        class: "h-7 px-2 rounded-lg bg-secondary items-center justify-center",
                        onPress: () => transitionSelectedState("Done"),
                        children: Text({
                          class: "text-[11px] font-medium text-secondary-foreground",
                          children: () => t("markDoneBtn"),
                        }),
                      }),
                      Button({
                        class: "h-7 px-2 rounded-lg bg-muted items-center justify-center",
                        onPress: () => {
                          const i = selectedIssue();
                          if (i && i.url && i.url.startsWith("https://")) host.openUrl(i.url);
                        },
                        children: Text({
                          class: "text-[11px] font-medium text-foreground",
                          children: () => t("openLinearBtn"),
                        }),
                      }),
                    ],
                  }),
                ],
              }),
              // Description & Comments Markdown Reader
              Scroll({
                class: "flex-1 rounded-xl bg-card border border-border",
                contentClass: "p-3",
                children: TextView({
                  get markdown() {
                    const i = selectedIssue();
                    return i ? buildIssueMarkdown(i) : "";
                  },
                }),
              }),
              // Quick Add Comment Bar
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
  { name: "plugin__linear-connector__list_issues", desc: "List/search Linear issues by team, state & assignee" },
  { name: "plugin__linear-connector__get_issue", desc: "Fetch full issue details, branchName & comments" },
  { name: "plugin__linear-connector__create_issue", desc: "Create a Linear issue with Markdown body & priority" },
  { name: "plugin__linear-connector__update_issue_state", desc: "Transition issue to a team workflow state" },
  { name: "plugin__linear-connector__add_comment", desc: "Post a Markdown progress comment on an issue" },
  { name: "plugin__linear-connector__on_git_commit", desc: "Auto-detect ENG-123 in commits & post progress notes" },
  { name: "plugin__linear-connector__handle_webhook", desc: "Persist verified HMAC-SHA256 Linear webhooks" },
];

function renderToolsTab() {
  return Scroll({
    class: "flex-1",
    contentClass: "flex-col gap-2 pb-3",
    children: [
      Text({
        class: "text-xs font-semibold text-foreground",
        children: () => t("webhooksHeading"),
      }),
      cond(
        () => webhookEvents().length > 0,
        () =>
          View({
            class: "flex-col gap-1.5",
            children: each(
              () => webhookEvents().slice(0, 8),
              (ev) =>
                View({
                  class: "p-2 rounded-lg bg-card border border-border flex-col gap-0.5",
                  children: [
                    Text({
                      class: "text-[11px] font-semibold text-foreground",
                      children: () => {
                        const item = ev();
                        return item.eventType + ":" + item.action + (item.identifier ? " · " + item.identifier : "");
                      },
                    }),
                    Text({
                      class: "text-[11px] text-muted-foreground",
                      children: () => ev().title,
                    }),
                  ],
                }),
              (ev) => ev.id,
            ),
          }),
        () =>
          Text({
            class: "text-xs text-muted-foreground",
            children: () => t("noWebhooksYet"),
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
                .then(() => { if (isConnected()) fetchIssues(); }),
            children: Text({
              class: "text-[11px] font-medium text-foreground",
              children: () => t("refreshBtn"),
            }),
          }),
        ],
      }),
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

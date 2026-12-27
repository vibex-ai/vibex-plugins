import { host, vibex } from "@vibex-ai/api";
import { mount, signal, computed, View, Text, Scroll, Button, Input, TextView } from "@vibex-ai/ui";
import { cond, each } from "nsh:rt";

// Official Vibex Jira & Confluence Connector — Native GPUI Right-Rail Panel
// Supports Enterprise Private LAN (Server / Data Center) and Atlassian Cloud.

const KV_TOOL_LOG_KEY = "jira_confluence:tool_log:v1";

// ---------------------------------------------------------------------------
// Localization Table (en, zh-CN, zh-TW, ja) with live EN / 中文 toggle
// ---------------------------------------------------------------------------

const STRINGS = {
  en: {
    appTitle: "Jira & Confluence",
    modeLan: "Private LAN",
    modeCloud: "Atlassian Cloud",
    statusReady: "Connected",
    statusSetup: "Setup Required",
    tabJira: "Jira Issues",
    tabConfluence: "Confluence Docs",
    tabTools: "Tools & Status",
    jqlPlaceholder: "JQL query or leave empty for recent issues…",
    cqlPlaceholder: "Search Confluence pages (CQL text)…",
    searchBtn: "Search",
    refreshBtn: "Refresh",
    testConnBtn: "Test Connection",
    sendToAgentBtn: "Send to Agent",
    openExternalBtn: "Open",
    backToListBtn: "← List",
    setupTitle: "Connect Jira & Confluence",
    setupBody:
      "Supports both Enterprise Private LAN (Server / Data Center via privateHosts) and Atlassian Cloud (*.atlassian.net). Credentials stay strictly inside your OS Keychain and never enter the JS sandbox.",
    setupStep1:
      "1. Open Config Center → Plugins → Jira & Confluence Connector → Settings.",
    setupStep2:
      "2. Choose server_dc (Bearer PAT) or cloud (Base64 email:api_token), set Jira Base URL, and save.",
    setupStep3:
      "3. Approve the private host permission prompt for internal LAN instances (cloud metadata hosts are always blocked).",
    recheckBtn: "Check Connection",
    emptyJira: "No Jira issues matched. Adjust your JQL or configure defaultProjectKey in Settings.",
    emptyConfluence: "No Confluence pages matched. Enter a keyword or configure defaultConfluenceSpace in Settings.",
    descriptionHeading: "Description",
    subtasksHeading: "Subtasks",
    commentsHeading: "Comments",
    noComments: "No comments yet.",
    commentPlaceholder: "Write a Jira comment (auto-formatted for v2 / Cloud v3 ADF)…",
    postCommentBtn: "Comment",
    transitionPlaceholder: "Transition name (e.g. In Progress, Done)…",
    transitionBtn: "Transition",
    connCardTitle: "Connection & Security Posture",
    labelDeployment: "Deployment Mode",
    labelJiraHost: "Jira Host",
    labelConfHost: "Confluence Host",
    labelToken: "Server/DC PAT (jiraToken)",
    labelBasic: "Cloud Basic Auth (atlassianBasicAuth)",
    labelProject: "Default Project",
    labelSpace: "Default Space",
    configured: "Configured",
    notConfigured: "Not set",
    securityNote:
      "Zero plaintext leak: Authorization headers are injected exclusively by the Rust host proxy across Desktop and Server. Cloud metadata endpoints are unconditionally blocked.",
    toolsHeading: "Pure-JS Agent Tools (Warm QuickJS Pool)",
    toolsSub: "Exposed automatically to every Agent in Vibex via Agent-delegation.",
    recentCallsHeading: "Recent Tool Invocations",
    noCallsYet: "Ask any Agent to inspect a Jira ticket or Confluence spec to see live calls here.",
    toastSentAgent: "Sent context to active Agent session",
    toastCommentOk: "Posted Jira comment",
    toastTransitionOk: "Transitioned issue to ",
    toastConnOk: "Connection verified",
    errPrefix: "Error",
    langToggle: "中文",
  },
  "zh-CN": {
    appTitle: "Jira 与 Confluence",
    modeLan: "私有化内网",
    modeCloud: "Atlassian Cloud",
    statusReady: "已连接",
    statusSetup: "待配置",
    tabJira: "Jira 工单",
    tabConfluence: "Confluence 文档",
    tabTools: "工具与状态",
    jqlPlaceholder: "输入 JQL 查询（留空显示最新工单）…",
    cqlPlaceholder: "搜索 Confluence 页面关键词（CQL）…",
    searchBtn: "搜索",
    refreshBtn: "刷新",
    testConnBtn: "测试连接",
    sendToAgentBtn: "发给 Agent",
    openExternalBtn: "打开链接",
    backToListBtn: "← 返回列表",
    setupTitle: "连接企业 Jira 与 Confluence",
    setupBody:
      "同时支持企业私有化内网（Server / Data Center，经由 privateHosts）与 Atlassian Cloud（*.atlassian.net）。凭证全程保存在系统密钥链中，绝不进入插件 JS 沙箱。",
    setupStep1: "1. 前往 配置中心 → 插件 → Jira 与 Confluence 企业连接器 → 配置。",
    setupStep2: "2. 选择 server_dc（个人访问令牌 PAT）或 cloud（Base64 邮箱:API_Token），填写服务地址并保存。",
    setupStep3: "3. 启用内网主机权限审批（Rust 宿主始终硬拦截云元数据端点，保障内网安全）。",
    recheckBtn: "重新检测连接",
    emptyJira: "未找到匹配的 Jira 工单。请调整 JQL 或在配置中设置默认项目 Key。",
    emptyConfluence: "未找到匹配的 Confluence 页面。请输入关键词或在配置中设置默认空间。",
    descriptionHeading: "工单描述",
    subtasksHeading: "子任务",
    commentsHeading: "评论记录",
    noComments: "暂无评论。",
    commentPlaceholder: "输入 Jira 评论（自动适配 Server v2 文本 / Cloud v3 ADF）…",
    postCommentBtn: "发表评论",
    transitionPlaceholder: "目标状态名称（如 In Progress、Done）…",
    transitionBtn: "流转状态",
    connCardTitle: "连接与安全态势",
    labelDeployment: "部署模式",
    labelJiraHost: "Jira 主机",
    labelConfHost: "Confluence 主机",
    labelToken: "Server/DC PAT（jiraToken）",
    labelBasic: "Cloud Basic 凭证（atlassianBasicAuth）",
    labelProject: "默认项目",
    labelSpace: "默认空间",
    configured: "已配置",
    notConfigured: "未设置",
    securityNote:
      "零明文泄漏：Authorization 请求头在桌面端与服务端均仅由 Rust 宿主代理注入，云元数据地址始终被硬拦截。",
    toolsHeading: "纯 JS Agent 工具（预热 QuickJS 池）",
    toolsSub: "通过 Agent-delegation 自动暴露给 Vibex 中的所有 Agent。",
    recentCallsHeading: "近期工具调用记录",
    noCallsYet: "让任意 Agent 查询 Jira 工单或 Confluence 文档即可在此查看实时记录。",
    toastSentAgent: "已将上下文发送到当前 Agent 会话",
    toastCommentOk: "已发表 Jira 评论",
    toastTransitionOk: "已流转工单至 ",
    toastConnOk: "连接测试成功",
    errPrefix: "错误",
    langToggle: "EN",
  },
  "zh-TW": {
    appTitle: "Jira 與 Confluence",
    modeLan: "私有化內網",
    modeCloud: "Atlassian Cloud",
    statusReady: "已連線",
    statusSetup: "待設定",
    tabJira: "Jira 工單",
    tabConfluence: "Confluence 文件",
    tabTools: "工具與狀態",
    jqlPlaceholder: "輸入 JQL 查詢（留空顯示最新工單）…",
    cqlPlaceholder: "搜尋 Confluence 頁面關鍵字（CQL）…",
    searchBtn: "搜尋",
    refreshBtn: "重新整理",
    testConnBtn: "測試連線",
    sendToAgentBtn: "傳給 Agent",
    openExternalBtn: "開啟連結",
    backToListBtn: "← 返回清單",
    setupTitle: "連線企業 Jira 與 Confluence",
    setupBody:
      "同時支援企業私有化內網（Server / Data Center）與 Atlassian Cloud。憑證全程保存在系統鑰匙圈中，絕不進入外掛沙盒。",
    setupStep1: "1. 前往 設定中心 → 外掛 → Jira 與 Confluence 企業連接器 → 設定。",
    setupStep2: "2. 選擇 server_dc（PAT）或 cloud（Base64 email:api_token），填寫網址並儲存。",
    setupStep3: "3. 核准內網主機權限（雲端中繼資料位址始終由宿主攔截）。",
    recheckBtn: "重新檢查連線",
    emptyJira: "找不到符合的 Jira 工單。",
    emptyConfluence: "找不到符合的 Confluence 頁面。",
    descriptionHeading: "工單描述",
    subtasksHeading: "子任務",
    commentsHeading: "評論紀錄",
    noComments: "尚無評論。",
    commentPlaceholder: "輸入 Jira 評論…",
    postCommentBtn: "發表評論",
    transitionPlaceholder: "目標狀態名稱（如 In Progress、Done）…",
    transitionBtn: "轉換狀態",
    connCardTitle: "連線與安全態勢",
    labelDeployment: "部署模式",
    labelJiraHost: "Jira 主機",
    labelConfHost: "Confluence 主機",
    labelToken: "Server/DC PAT",
    labelBasic: "Cloud Basic 憑證",
    labelProject: "預設專案",
    labelSpace: "預設空間",
    configured: "已設定",
    notConfigured: "未設定",
    securityNote: "憑證僅於 Rust 宿主代理注入，雲端中繼資料位址始終被阻擋。",
    toolsHeading: "純 JS Agent 工具",
    toolsSub: "已自動暴露給所有 Vibex Agent。",
    recentCallsHeading: "近期工具呼叫紀錄",
    noCallsYet: "讓 Agent 查詢工單或文件後會在此顯示。",
    toastSentAgent: "已傳送至目前 Agent 會話",
    toastCommentOk: "已發表 Jira 評論",
    toastTransitionOk: "已轉換工單狀態至 ",
    toastConnOk: "連線驗證成功",
    errPrefix: "錯誤",
    langToggle: "EN",
  },
  ja: {
    appTitle: "Jira & Confluence",
    modeLan: "社内 LAN",
    modeCloud: "Atlassian Cloud",
    statusReady: "接続済み",
    statusSetup: "未設定",
    tabJira: "Jira 課題",
    tabConfluence: "Confluence 文書",
    tabTools: "ツールと状態",
    jqlPlaceholder: "JQL を入力（空欄で最近の課題を取得）…",
    cqlPlaceholder: "Confluence ページを検索（CQL）…",
    searchBtn: "検索",
    refreshBtn: "更新",
    testConnBtn: "接続テスト",
    sendToAgentBtn: "Agent に送信",
    openExternalBtn: "開く",
    backToListBtn: "← 一覧へ",
    setupTitle: "Jira & Confluence を接続",
    setupBody:
      "オンプレミス LAN（Server / Data Center）と Atlassian Cloud の両方に対応。認証情報は OS キーチェーンのみに保存されます。",
    setupStep1: "1. 設定センター → プラグイン → Jira & Confluence コネクタ → 設定を開きます。",
    setupStep2: "2. server_dc または cloud を選び、URL とトークンを保存します。",
    setupStep3: "3. 社内ホスト権限を承認します（クラウドメタデータ宛先は常にブロックされます）。",
    recheckBtn: "接続を再確認",
    emptyJira: "一致する Jira 課題が見つかりません。",
    emptyConfluence: "一致する Confluence ページが見つかりません。",
    descriptionHeading: "説明",
    subtasksHeading: "サブタスク",
    commentsHeading: "コメント",
    noComments: "コメントはまだありません。",
    commentPlaceholder: "Jira コメントを入力…",
    postCommentBtn: "投稿",
    transitionPlaceholder: "遷移名（例: In Progress, Done）…",
    transitionBtn: "遷移",
    connCardTitle: "接続とセキュリティ状態",
    labelDeployment: "デプロイモード",
    labelJiraHost: "Jira ホスト",
    labelConfHost: "Confluence ホスト",
    labelToken: "Server/DC PAT",
    labelBasic: "Cloud Basic 認証",
    labelProject: "既定プロジェクト",
    labelSpace: "既定スペース",
    configured: "設定済み",
    notConfigured: "未設定",
    securityNote: "認証ヘッダーは Rust ホストのみが注入し、クラウドメタデータは常に遮断されます。",
    toolsHeading: "純 JS Agent ツール",
    toolsSub: "すべての Vibex Agent から自動的に利用できます。",
    recentCallsHeading: "最近のツール呼び出し",
    noCallsYet: "Agent に Jira / Confluence の検索を依頼するとここに表示されます。",
    toastSentAgent: "アクティブな Agent セッションへ送信しました",
    toastCommentOk: "Jira コメントを投稿しました",
    toastTransitionOk: "ステータスを変更しました: ",
    toastConnOk: "接続を確認しました",
    errPrefix: "エラー",
    langToggle: "EN",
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
// Reactive State Signals
// ---------------------------------------------------------------------------

const activeLocale = signal("en");
const isDarkTheme = signal(true);
const activeTab = signal("jira");
const workspaceName = signal("");

const deploymentMode = signal("server_dc");
const jiraBaseUrl = signal("");
const confluenceBaseUrl = signal("");
const defaultProjectKey = signal("");
const defaultConfluenceSpace = signal("");
const hasJiraToken = signal(false);
const hasBasicAuth = signal(false);

const jqlQuery = signal("");
const issues = signal([]);
const selectedIssue = signal(null);
const commentDraft = signal("");
const transitionDraft = signal("");

const cqlQuery = signal("");
const confPages = signal([]);
const selectedPage = signal(null);

const toolLog = signal([]);
const isBusy = signal(false);
const statusError = signal("");
const probeMessage = signal("");

function t(key) {
  const table = STRINGS[activeLocale()] || STRINGS.en;
  return table[key] || STRINGS.en[key] || key;
}

function inputText(ev) {
  return typeof ev === "string" ? ev : String((ev && ev.value) || "");
}

function trimTrailingSlashes(raw) {
  let out = String(raw || "").trim();
  while (out.endsWith("/")) out = out.slice(0, -1);
  return out;
}

function extractHostLabel(rawUrl) {
  const s = trimTrailingSlashes(rawUrl);
  if (!s) return "";
  const idx = s.indexOf("://");
  const rest = idx >= 0 ? s.slice(idx + 3) : s;
  const slash = rest.indexOf("/");
  return slash >= 0 ? rest.slice(0, slash) : rest;
}

const isConfigured = computed(() => {
  const hasUrl = Boolean(jiraBaseUrl() || confluenceBaseUrl());
  const hasCred = hasJiraToken() || hasBasicAuth();
  return hasUrl && hasCred;
});

const isPrivateLan = computed(() => {
  const hostLabel = extractHostLabel(jiraBaseUrl() || confluenceBaseUrl()).toLowerCase();
  if (!hostLabel) return deploymentMode() === "server_dc";
  return !hostLabel.endsWith(".atlassian.net");
});

// ---------------------------------------------------------------------------
// Converters (Shared ADF & Confluence Storage XHTML -> Markdown)
// ---------------------------------------------------------------------------

function applyTextMarks(text, marks) {
  if (!Array.isArray(marks) || marks.length === 0) return text;
  let out = text;
  for (const mark of marks) {
    if (!mark || !mark.type) continue;
    if (mark.type === "code") out = "`" + out + "`";
    else if (mark.type === "strong") out = "**" + out + "**";
    else if (mark.type === "em") out = "*" + out + "*";
    else if (mark.type === "strike") out = "~~" + out + "~~";
    else if (mark.type === "link" && mark.attrs && mark.attrs.href) {
      out = "[" + out + "](" + String(mark.attrs.href) + ")";
    }
  }
  return out;
}

function adfNodeToMarkdown(node, depth) {
  if (!node) return "";
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map((c) => adfNodeToMarkdown(c, depth)).join("");
  const type = String(node.type || "");
  const children = Array.isArray(node.content) ? node.content : [];
  const attrs = node.attrs && typeof node.attrs === "object" ? node.attrs : {};

  switch (type) {
    case "doc":
      return children.map((c) => adfNodeToMarkdown(c, depth)).filter((s) => s.trim()).join("\n\n");
    case "text":
      return applyTextMarks(String(node.text || ""), node.marks);
    case "hardBreak":
      return "\n";
    case "paragraph":
      return children.map((c) => adfNodeToMarkdown(c, depth)).join("");
    case "heading": {
      const lvl = Math.min(6, Math.max(1, Number(attrs.level) || 2));
      return "#".repeat(lvl) + " " + children.map((c) => adfNodeToMarkdown(c, depth)).join("").trim();
    }
    case "bulletList":
      return children
        .map((item) => "  ".repeat(Math.max(0, depth)) + "- " + adfNodeToMarkdown(item, depth + 1).trim())
        .join("\n");
    case "orderedList":
      return children
        .map((item, idx) => "  ".repeat(Math.max(0, depth)) + (idx + 1) + ". " + adfNodeToMarkdown(item, depth + 1).trim())
        .join("\n");
    case "listItem":
      return children.map((c) => adfNodeToMarkdown(c, depth)).filter((s) => s.trim()).join("\n");
    case "codeBlock": {
      const lang = attrs.language ? String(attrs.language) : "";
      return "```" + lang + "\n" + children.map((c) => adfNodeToMarkdown(c, depth)).join("") + "\n```";
    }
    case "blockquote":
      return children
        .map((c) => adfNodeToMarkdown(c, depth))
        .filter((s) => s.trim())
        .join("\n")
        .split("\n")
        .map((l) => "> " + l)
        .join("\n");
    case "rule":
      return "---";
    case "mention":
      return String(attrs.text || ("@" + (attrs.id || "user")));
    case "status":
      return "[" + String(attrs.text || "STATUS") + "]";
    case "inlineCard":
    case "blockCard":
      return attrs.url ? String(attrs.url) : "";
    default:
      return children.map((c) => adfNodeToMarkdown(c, depth)).join("");
  }
}

function adfToText(raw) {
  if (raw === null || raw === undefined) return "";
  if (typeof raw === "string") return raw.trim();
  if (typeof raw === "object") return adfNodeToMarkdown(raw, 0).trim();
  return String(raw).trim();
}

function textToAdf(rawText) {
  const lines = String(rawText || "").split("\r\n").join("\n").split("\n");
  const content = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    content.push({
      type: "paragraph",
      content: [{ type: "text", text: trimmed }],
    });
  }
  if (content.length === 0) {
    content.push({ type: "paragraph", content: [{ type: "text", text: " " }] });
  }
  return { type: "doc", version: 1, content };
}

function decodeHtmlEntities(input) {
  let out = String(input || "");
  out = out.split("&nbsp;").join(" ");
  out = out.split("&lt;").join("<");
  out = out.split("&gt;").join(">");
  out = out.split("&quot;").join('"');
  out = out.split("&#39;").join("'");
  out = out.split("&apos;").join("'");
  out = out.replace(/&#(\d+);/g, (_m, dec) => {
    const code = parseInt(dec, 10);
    return Number.isFinite(code) ? String.fromCodePoint(code) : "";
  });
  out = out.split("&amp;").join("&");
  return out;
}

function stripTagsSimple(html) {
  return decodeHtmlEntities(String(html || "").replace(/<[^>]+>/g, ""));
}

function confluenceStorageToMarkdown(storageHtml) {
  if (!storageHtml) return "";
  let s = String(storageHtml).split("\r\n").join("\n");
  const codeBlocks = [];
  const codeMacroRe = new RegExp(
    "<ac:structured-macro[^>]*ac:name=[\"']code[\"'][^>]*>([\\s\\S]*?)<\\/ac:structured-macro>",
    "gi",
  );
  s = s.replace(codeMacroRe, (_full, inner) => {
    const langRe = new RegExp(
      "<ac:parameter[^>]*ac:name=[\"']language[\"'][^>]*>([\\s\\S]*?)<\\/ac:parameter>",
      "i",
    );
    const langMatch = langRe.exec(inner);
    const lang = langMatch ? stripTagsSimple(langMatch[1]).trim() : "";
    const bodyRe = new RegExp(
      "<ac:plain-text-body[^>]*>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?<\\/ac:plain-text-body>",
      "i",
    );
    const bodyMatch = bodyRe.exec(inner);
    const code = bodyMatch ? decodeHtmlEntities(bodyMatch[1]) : stripTagsSimple(inner);
    const token = "@@CODEBLOCK_" + codeBlocks.length + "@@";
    codeBlocks.push("\n```" + lang + "\n" + code.trimEnd() + "\n```\n");
    return token;
  });

  s = s.replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, (_m, inner) => {
    const token = "@@CODEBLOCK_" + codeBlocks.length + "@@";
    codeBlocks.push("\n```\n" + stripTagsSimple(inner).trimEnd() + "\n```\n");
    return token;
  });

  for (let lvl = 1; lvl <= 6; lvl += 1) {
    const re = new RegExp("<h" + lvl + "[^>]*>([\\s\\S]*?)<\\/h" + lvl + ">", "gi");
    s = s.replace(re, (_m, inner) => {
      const txt = stripTagsSimple(inner).trim();
      return txt ? "\n\n" + "#".repeat(lvl) + " " + txt + "\n\n" : "";
    });
  }

  const linkRe = new RegExp("<a[^>]*href=[\"']([^\"']+)[\"'][^>]*>([\\s\\S]*?)<\\/a>", "gi");
  s = s.replace(linkRe, (_m, href, label) => {
    const txt = stripTagsSimple(label).trim();
    const url = decodeHtmlEntities(href).trim();
    return txt ? "[" + txt + "](" + url + ")" : url;
  });
  s = s.replace(/<(?:strong|b)[^>]*>([\s\S]*?)<\/(?:strong|b)>/gi, (_m, inner) => {
    const txt = stripTagsSimple(inner).trim();
    return txt ? "**" + txt + "**" : "";
  });
  s = s.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_m, inner) => {
    const txt = stripTagsSimple(inner).trim();
    return txt ? "`" + txt + "`" : "";
  });
  s = s.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_m, inner) => {
    const txt = stripTagsSimple(inner).replace(/\s+/g, " ").trim();
    return txt ? "\n- " + txt : "";
  });
  s = s.replace(/<br[^>]*\/?>/gi, "\n");
  s = s.replace(/<\/(?:p|div|ul|ol|tr)>/gi, "\n\n");
  s = stripTagsSimple(s);

  for (let i = 0; i < codeBlocks.length; i += 1) {
    s = s.split("@@CODEBLOCK_" + i + "@@").join(codeBlocks[i]);
  }
  return s.replace(/\n{3,}/g, "\n\n").trim();
}

// ---------------------------------------------------------------------------
// Host Settings & Keychain-Proxied Atlassian API Calls
// ---------------------------------------------------------------------------

function escapeCqlLiteral(raw) {
  return String(raw || "").trim().split("\\").join("\\\\").split('"').join('\\"');
}

function buildAuthHeader() {
  if (deploymentMode() === "cloud") {
    if (hasBasicAuth()) return "Basic ${secret:atlassianBasicAuth}";
    if (hasJiraToken()) return "Bearer ${secret:jiraToken}";
    throw new Error("Configure atlassianBasicAuth or jiraToken in plugin Settings.");
  }
  if (hasJiraToken()) return "Bearer ${secret:jiraToken}";
  if (hasBasicAuth()) return "Basic ${secret:atlassianBasicAuth}";
  throw new Error("Configure jiraToken in plugin Settings.");
}

function formatHttpError(res, fallback) {
  if (!res) return fallback || "HTTP request failed";
  const j = res.json;
  if (j && typeof j === "object") {
    if (Array.isArray(j.errorMessages) && j.errorMessages.length > 0) {
      return "HTTP " + res.status + ": " + j.errorMessages.join("; ");
    }
    if (typeof j.message === "string" && j.message.trim()) {
      return "HTTP " + res.status + ": " + j.message.trim();
    }
  }
  const snippet = res.body ? String(res.body).slice(0, 180).trim() : "";
  return "HTTP " + res.status + (snippet ? ": " + snippet : "");
}

async function atlassianHttp(method, url, body) {
  const req = {
    method,
    url,
    headers: {
      Authorization: buildAuthHeader(),
      Accept: "application/json",
    },
  };
  if (body !== undefined && body !== null) {
    req.headers["Content-Type"] = "application/json";
    req.body = body;
  }
  return vibex.http.request(req);
}

async function refreshConfigAndSecrets() {
  const [settingsRes, tokenRes, basicRes, logRes] = await Promise.allSettled([
    vibex.app.settings(),
    vibex.secrets.has("jiraToken"),
    vibex.secrets.has("atlassianBasicAuth"),
    vibex.storage.get(KV_TOOL_LOG_KEY),
  ]);

  const values =
    settingsRes.status === "fulfilled" && settingsRes.value && settingsRes.value.values
      ? settingsRes.value.values
      : {};

  const jUrl = trimTrailingSlashes(values.jiraBaseUrl || "");
  const jHost = extractHostLabel(jUrl).toLowerCase();
  const isCloudHost = jHost.endsWith(".atlassian.net");
  const rawMode = String(values.deploymentMode || "").trim();
  const mode =
    rawMode === "cloud" || rawMode === "server_dc"
      ? rawMode
      : isCloudHost
        ? "cloud"
        : "server_dc";

  let cUrl = trimTrailingSlashes(values.confluenceBaseUrl || "");
  if (!cUrl && jUrl) {
    cUrl = mode === "cloud" || isCloudHost ? jUrl + "/wiki" : jUrl;
  }

  deploymentMode.set(mode);
  jiraBaseUrl.set(jUrl);
  confluenceBaseUrl.set(cUrl);
  defaultProjectKey.set(String(values.defaultProjectKey || "").trim());
  defaultConfluenceSpace.set(String(values.defaultConfluenceSpace || "").trim());

  if (tokenRes.status === "fulfilled" && tokenRes.value) {
    hasJiraToken.set(Boolean(tokenRes.value.configured || tokenRes.value.has));
  }
  if (basicRes.status === "fulfilled" && basicRes.value) {
    hasBasicAuth.set(Boolean(basicRes.value.configured || basicRes.value.has));
  }
  if (logRes.status === "fulfilled" && Array.isArray(logRes.value)) {
    toolLog.set(logRes.value);
  }
}

async function recordToolLog(toolName, status, summary) {
  const next = [
    {
      id: Date.now() + "-" + Math.random().toString(36).slice(2, 6),
      toolName,
      status,
      summary: String(summary || "").slice(0, 140),
      at: new Date().toISOString().slice(11, 19),
    },
    ...toolLog(),
  ].slice(0, 20);
  toolLog.set(next);
  try {
    await vibex.storage.set(KV_TOOL_LOG_KEY, next);
  } catch {
    // Non-fatal
  }
}

// ---------------------------------------------------------------------------
// Jira & Confluence Domain Actions (Shared by UI and agent.tool.invoke)
// ---------------------------------------------------------------------------

async function apiSearchJira({ jql = "", projectKey = "", maxResults = 15 } = {}) {
  const base = jiraBaseUrl();
  if (!base) throw new Error("jiraBaseUrl is not configured in Settings.");
  const proj = String(projectKey || defaultProjectKey() || "").trim();
  const limit = Math.min(50, Math.max(1, Number(maxResults) || 15));
  let finalJql = String(jql || "").trim();
  if (!finalJql) {
    finalJql = proj
      ? 'project = "' + escapeCqlLiteral(proj) + '" ORDER BY updated DESC'
      : "ORDER BY updated DESC";
  } else if (proj && !finalJql.toLowerCase().includes("project")) {
    finalJql = 'project = "' + escapeCqlLiteral(proj) + '" AND (' + finalJql + ")";
  }
  const fields = ["summary", "status", "priority", "issuetype", "assignee", "updated"];
  let res;
  if (deploymentMode() === "cloud") {
    res = await atlassianHttp("POST", base + "/rest/api/3/search/jql", {
      jql: finalJql,
      maxResults: limit,
      fields,
    });
    if (!res || res.status === 404 || res.status === 410) {
      res = await atlassianHttp("POST", base + "/rest/api/3/search", {
        jql: finalJql,
        maxResults: limit,
        fields,
      });
    }
  } else {
    res = await atlassianHttp("POST", base + "/rest/api/2/search", {
      jql: finalJql,
      maxResults: limit,
      fields,
    });
  }
  if (!res || !res.ok) throw new Error(formatHttpError(res, "Jira search failed"));
  const data = res.json || {};
  const list = (Array.isArray(data.issues) ? data.issues : []).map((it) => {
    const f = it.fields || {};
    const key = String(it.key || "");
    return {
      id: String(it.id || ""),
      key,
      summary: String(f.summary || ""),
      status: String((f.status && f.status.name) || ""),
      priority: String((f.priority && f.priority.name) || ""),
      issueType: String((f.issuetype && f.issuetype.name) || ""),
      assignee: String((f.assignee && (f.assignee.displayName || f.assignee.name)) || "Unassigned"),
      updated: String(f.updated || "").slice(0, 10),
      url: base + "/browse/" + key,
    };
  });
  return {
    deploymentMode: deploymentMode(),
    jql: finalJql,
    total: typeof data.total === "number" ? data.total : list.length,
    count: list.length,
    issues: list,
  };
}

async function apiGetJiraIssue(issueKeyRaw) {
  const base = jiraBaseUrl();
  if (!base) throw new Error("jiraBaseUrl is not configured in Settings.");
  const issueKey = String(issueKeyRaw || "").trim().toUpperCase();
  if (!issueKey) throw new Error("issueKey is required.");
  const apiBase = deploymentMode() === "cloud" ? "/rest/api/3" : "/rest/api/2";
  const url =
    base +
    apiBase +
    "/issue/" +
    encodeURIComponent(issueKey) +
    "?fields=summary,status,priority,issuetype,assignee,reporter,description,comment,subtasks,labels,created,updated";
  const res = await atlassianHttp("GET", url);
  if (!res || !res.ok) throw new Error(formatHttpError(res, "Failed to load " + issueKey));
  const data = res.json || {};
  const f = data.fields || {};
  const rawComments = f.comment && Array.isArray(f.comment.comments) ? f.comment.comments : [];
  const rawSubtasks = Array.isArray(f.subtasks) ? f.subtasks : [];
  return {
    deploymentMode: deploymentMode(),
    id: String(data.id || ""),
    key: String(data.key || issueKey),
    summary: String(f.summary || ""),
    status: String((f.status && f.status.name) || ""),
    priority: String((f.priority && f.priority.name) || ""),
    issueType: String((f.issuetype && f.issuetype.name) || ""),
    assignee: String((f.assignee && (f.assignee.displayName || f.assignee.name)) || "Unassigned"),
    reporter: String((f.reporter && (f.reporter.displayName || f.reporter.name)) || ""),
    labels: Array.isArray(f.labels) ? f.labels.map(String) : [],
    created: String(f.created || "").slice(0, 10),
    updated: String(f.updated || "").slice(0, 10),
    url: base + "/browse/" + encodeURIComponent(String(data.key || issueKey)),
    description: adfToText(f.description),
    comments: rawComments.slice(-20).map((c) => ({
      id: String(c.id || ""),
      author: String((c.author && (c.author.displayName || c.author.name)) || "Unknown"),
      created: String(c.created || "").slice(0, 19).replace("T", " "),
      body: adfToText(c.body),
    })),
    subtasks: rawSubtasks.map((st) => ({
      key: String(st.key || ""),
      summary: String((st.fields && st.fields.summary) || ""),
      status: String((st.fields && st.fields.status && st.fields.status.name) || ""),
    })),
  };
}

async function apiTransitionJiraIssue(issueKeyRaw, transitionNameRaw) {
  const base = jiraBaseUrl();
  if (!base) throw new Error("jiraBaseUrl is not configured in Settings.");
  const issueKey = String(issueKeyRaw || "").trim().toUpperCase();
  const targetName = String(transitionNameRaw || "").trim();
  if (!issueKey || !targetName) throw new Error("issueKey and transitionName are required.");
  const apiBase = deploymentMode() === "cloud" ? "/rest/api/3" : "/rest/api/2";
  const transUrl = base + apiBase + "/issue/" + encodeURIComponent(issueKey) + "/transitions";
  const listRes = await atlassianHttp("GET", transUrl);
  if (!listRes || !listRes.ok) throw new Error(formatHttpError(listRes, "Failed to load transitions"));
  const transitions =
    listRes.json && Array.isArray(listRes.json.transitions) ? listRes.json.transitions : [];
  const targetLower = targetName.toLowerCase();
  let matched = transitions.find((tr) => String(tr.name || "").trim().toLowerCase() === targetLower);
  if (!matched) {
    matched = transitions.find(
      (tr) => tr.to && typeof tr.to.name === "string" && tr.to.name.trim().toLowerCase() === targetLower,
    );
  }
  if (!matched) {
    const avail = transitions.map((tr) => String(tr.name || "")).filter(Boolean).join(", ");
    throw new Error('Transition "' + targetName + '" not available. Options: ' + (avail || "none"));
  }
  const postRes = await atlassianHttp("POST", transUrl, { transition: { id: String(matched.id) } });
  if (!postRes || !postRes.ok) throw new Error(formatHttpError(postRes, "Transition failed"));
  return {
    ok: true,
    issueKey,
    transitionId: String(matched.id),
    transitionName: String(matched.name || targetName),
    toStatus: String((matched.to && matched.to.name) || matched.name || targetName),
  };
}

async function apiAddJiraComment(issueKeyRaw, bodyRaw) {
  const base = jiraBaseUrl();
  if (!base) throw new Error("jiraBaseUrl is not configured in Settings.");
  const issueKey = String(issueKeyRaw || "").trim().toUpperCase();
  const bodyText = String(bodyRaw || "").trim();
  if (!issueKey || !bodyText) throw new Error("issueKey and body are required.");
  const apiBase = deploymentMode() === "cloud" ? "/rest/api/3" : "/rest/api/2";
  const url = base + apiBase + "/issue/" + encodeURIComponent(issueKey) + "/comment";
  const payload = deploymentMode() === "cloud" ? { body: textToAdf(bodyText) } : { body: bodyText };
  const res = await atlassianHttp("POST", url, payload);
  if (!res || !res.ok) throw new Error(formatHttpError(res, "Failed to post comment"));
  const data = res.json || {};
  return { ok: true, issueKey, commentId: String(data.id || ""), deploymentMode: deploymentMode() };
}

async function apiSearchConfluence({ query = "", spaceKey = "", limit = 12 } = {}) {
  const base = confluenceBaseUrl();
  if (!base) throw new Error("confluenceBaseUrl is not configured in Settings.");
  const q = String(query || "").trim();
  const sp = String(spaceKey || defaultConfluenceSpace() || "").trim();
  const max = Math.min(30, Math.max(1, Number(limit) || 12));
  const clauses = ["type = page"];
  if (sp) clauses.push('space = "' + escapeCqlLiteral(sp) + '"');
  if (q) clauses.push('text ~ "' + escapeCqlLiteral(q) + '"');
  const cql = clauses.join(" AND ") + " ORDER BY lastmodified DESC";
  const url =
    base +
    "/rest/api/content/search?cql=" +
    encodeURIComponent(cql) +
    "&limit=" +
    max +
    "&expand=space,version,history.lastUpdated";
  const res = await atlassianHttp("GET", url);
  if (!res || !res.ok) throw new Error(formatHttpError(res, "Confluence search failed"));
  const data = res.json || {};
  const pages = (Array.isArray(data.results) ? data.results : []).map((item) => {
    const webui = item._links && item._links.webui ? String(item._links.webui) : "";
    const pageUrl = webui
      ? webui.startsWith("http")
        ? webui
        : base + (webui.startsWith("/") ? webui : "/" + webui)
      : base;
    const when =
      (item.version && item.version.when) ||
      (item.history && item.history.lastUpdated && item.history.lastUpdated.when) ||
      "";
    return {
      id: String(item.id || ""),
      title: String(item.title || "Untitled"),
      spaceKey: String((item.space && item.space.key) || ""),
      spaceName: String((item.space && item.space.name) || ""),
      version: item.version && typeof item.version.number === "number" ? item.version.number : 1,
      updated: String(when).slice(0, 10),
      url: pageUrl,
    };
  });
  return { deploymentMode: deploymentMode(), cql, count: pages.length, pages };
}

async function apiGetConfluencePage(pageIdRaw) {
  const base = confluenceBaseUrl();
  if (!base) throw new Error("confluenceBaseUrl is not configured in Settings.");
  const pageId = String(pageIdRaw || "").trim();
  if (!pageId) throw new Error("pageId is required.");
  const url =
    base + "/rest/api/content/" + encodeURIComponent(pageId) + "?expand=body.storage,space,version";
  const res = await atlassianHttp("GET", url);
  if (!res || !res.ok) throw new Error(formatHttpError(res, "Failed to load Confluence page"));
  const data = res.json || {};
  const storageHtml =
    data.body && data.body.storage && typeof data.body.storage.value === "string"
      ? data.body.storage.value
      : "";
  const webui = data._links && data._links.webui ? String(data._links.webui) : "";
  const pageUrl = webui
    ? webui.startsWith("http")
      ? webui
      : base + (webui.startsWith("/") ? webui : "/" + webui)
    : base;
  return {
    deploymentMode: deploymentMode(),
    id: String(data.id || pageId),
    title: String(data.title || "Untitled"),
    spaceKey: String((data.space && data.space.key) || ""),
    spaceName: String((data.space && data.space.name) || ""),
    version: data.version && typeof data.version.number === "number" ? data.version.number : 1,
    updated: String((data.version && data.version.when) || "").slice(0, 10),
    url: pageUrl,
    markdown: confluenceStorageToMarkdown(storageHtml),
  };
}

// ---------------------------------------------------------------------------
// UI Actions & Agent Tool Execution Bridge
// ---------------------------------------------------------------------------

async function runJiraSearch() {
  statusError.set("");
  isBusy.set(true);
  try {
    const out = await apiSearchJira({ jql: jqlQuery(), maxResults: 20 });
    issues.set(out.issues);
  } catch (err) {
    statusError.set(err && err.message ? String(err.message) : String(err));
  } finally {
    isBusy.set(false);
  }
}

async function openIssueDetail(issueKey) {
  statusError.set("");
  isBusy.set(true);
  try {
    const detail = await apiGetJiraIssue(issueKey);
    selectedIssue.set(detail);
  } catch (err) {
    statusError.set(err && err.message ? String(err.message) : String(err));
  } finally {
    isBusy.set(false);
  }
}

async function submitJiraComment() {
  const issue = selectedIssue();
  const body = commentDraft().trim();
  if (!issue || !body) return;
  statusError.set("");
  isBusy.set(true);
  try {
    await apiAddJiraComment(issue.key, body);
    commentDraft.set("");
    await vibex.ui.toast({
      title: t("appTitle"),
      message: t("toastCommentOk") + " (" + issue.key + ")",
      level: "success",
    });
    await openIssueDetail(issue.key);
  } catch (err) {
    statusError.set(err && err.message ? String(err.message) : String(err));
  } finally {
    isBusy.set(false);
  }
}

async function submitJiraTransition() {
  const issue = selectedIssue();
  const target = transitionDraft().trim();
  if (!issue || !target) return;
  statusError.set("");
  isBusy.set(true);
  try {
    const res = await apiTransitionJiraIssue(issue.key, target);
    transitionDraft.set("");
    await vibex.ui.toast({
      title: t("appTitle"),
      message: t("toastTransitionOk") + res.toStatus,
      level: "success",
    });
    await openIssueDetail(issue.key);
    await runJiraSearch();
  } catch (err) {
    statusError.set(err && err.message ? String(err.message) : String(err));
  } finally {
    isBusy.set(false);
  }
}

async function sendActiveIssueToAgent() {
  const issue = selectedIssue();
  if (!issue) return;
  const commentLines = (issue.comments || [])
    .slice(-5)
    .map((c) => "- **" + c.author + "** (" + c.created + "): " + c.body)
    .join("\n");
  const subtaskLines = (issue.subtasks || [])
    .map((st) => "- `" + st.key + "` [" + st.status + "] " + st.summary)
    .join("\n");
  const text =
    "Jira Issue Context: **" +
    issue.key +
    " — " +
    issue.summary +
    "**\n" +
    "Status: " +
    issue.status +
    " | Priority: " +
    (issue.priority || "N/A") +
    " | Assignee: " +
    issue.assignee +
    "\n" +
    (issue.url ? "URL: " + issue.url + "\n" : "") +
    "\n### Description\n" +
    (issue.description || "(empty)") +
    (subtaskLines ? "\n\n### Subtasks\n" + subtaskLines : "") +
    (commentLines ? "\n\n### Recent Comments\n" + commentLines : "");

  try {
    await vibex.agent.sendMessage({ text: text.slice(0, 7500) });
    await vibex.ui.toast({
      title: t("appTitle"),
      message: t("toastSentAgent"),
      level: "success",
    });
  } catch (err) {
    statusError.set(err && err.message ? String(err.message) : String(err));
  }
}

async function runConfluenceSearch() {
  statusError.set("");
  isBusy.set(true);
  try {
    const out = await apiSearchConfluence({ query: cqlQuery(), limit: 15 });
    confPages.set(out.pages);
  } catch (err) {
    statusError.set(err && err.message ? String(err.message) : String(err));
  } finally {
    isBusy.set(false);
  }
}

async function openConfluencePage(pageId) {
  statusError.set("");
  isBusy.set(true);
  try {
    const detail = await apiGetConfluencePage(pageId);
    selectedPage.set(detail);
  } catch (err) {
    statusError.set(err && err.message ? String(err.message) : String(err));
  } finally {
    isBusy.set(false);
  }
}

async function sendActivePageToAgent() {
  const page = selectedPage();
  if (!page) return;
  const text =
    "Confluence Page Context: **" +
    page.title +
    "**\n" +
    "Space: `" +
    (page.spaceKey || "N/A") +
    "` | Page ID: `" +
    page.id +
    "` | v" +
    page.version +
    "\n" +
    (page.url ? "URL: " + page.url + "\n" : "") +
    "\n" +
    (page.markdown || "(empty)").slice(0, 7000);
  try {
    await vibex.agent.sendMessage({ text });
    await vibex.ui.toast({
      title: t("appTitle"),
      message: t("toastSentAgent"),
      level: "success",
    });
  } catch (err) {
    statusError.set(err && err.message ? String(err.message) : String(err));
  }
}

async function testConnection() {
  statusError.set("");
  probeMessage.set("");
  isBusy.set(true);
  try {
    await refreshConfigAndSecrets();
    const out = await apiSearchJira({ maxResults: 1 });
    const msg =
      t("toastConnOk") +
      " (" +
      (isPrivateLan() ? t("modeLan") : t("modeCloud")) +
      " · " +
      out.total +
      " issues)";
    probeMessage.set(msg);
    await vibex.ui.toast({ title: t("appTitle"), message: msg, level: "success" });
  } catch (err) {
    const msg = err && err.message ? String(err.message) : String(err);
    statusError.set(msg);
  } finally {
    isBusy.set(false);
  }
}

async function handleAgentToolInvoke(req) {
  const callId = req && req.callId;
  const toolName = req && req.toolName;
  const args = (req && req.arguments) || {};
  if (!callId || !toolName) return;

  try {
    await refreshConfigAndSecrets();
    let result;
    if (toolName === "search_jira_issues") {
      result = await apiSearchJira(args);
      await recordToolLog(toolName, "ok", "Found " + result.count + " issues");
    } else if (toolName === "get_jira_issue") {
      result = await apiGetJiraIssue(args.issueKey);
      await recordToolLog(toolName, "ok", result.key + " · " + result.status);
    } else if (toolName === "transition_jira_issue") {
      result = await apiTransitionJiraIssue(args.issueKey, args.transitionName);
      await recordToolLog(toolName, "ok", result.issueKey + " -> " + result.toStatus);
    } else if (toolName === "add_jira_comment") {
      result = await apiAddJiraComment(args.issueKey, args.body);
      await recordToolLog(toolName, "ok", "Commented on " + result.issueKey);
    } else if (toolName === "search_confluence_pages") {
      result = await apiSearchConfluence(args);
      await recordToolLog(toolName, "ok", "Found " + result.count + " pages");
    } else if (toolName === "get_confluence_page") {
      result = await apiGetConfluencePage(args.pageId);
      await recordToolLog(toolName, "ok", result.title);
    } else {
      throw new Error("Unsupported tool: " + toolName);
    }
    await vibex.agent.respondTool({ callId, ok: true, result });
  } catch (err) {
    const message = err && err.message ? String(err.message) : String(err);
    await recordToolLog(toolName, "error", message);
    try {
      await vibex.agent.respondTool({ callId, ok: false, error: message });
    } catch {
      // Non-fatal
    }
  }
}

async function hydrateFromHost() {
  const [locRes, themeRes, wsRes] = await Promise.allSettled([
    vibex.app.locale(),
    vibex.theme.current(),
    vibex.workspace.activeWorkspace(),
  ]);
  if (locRes.status === "fulfilled" && locRes.value) {
    const raw = locRes.value.locale || locRes.value.bcp47 || locRes.value.language;
    if (raw) activeLocale.set(resolveLocaleKey(raw));
  }
  if (themeRes.status === "fulfilled" && themeRes.value && typeof themeRes.value.isDark === "boolean") {
    isDarkTheme.set(themeRes.value.isDark);
  }
  if (wsRes.status === "fulfilled" && wsRes.value && wsRes.value.projectName) {
    workspaceName.set(String(wsRes.value.projectName));
  }
  await refreshConfigAndSecrets();
  if (isConfigured()) {
    runJiraSearch().catch(() => {});
  }
}

// ---------------------------------------------------------------------------
// Host Event Subscriptions
// ---------------------------------------------------------------------------

host.on("agent.tool.invoke", (payload) => {
  handleAgentToolInvoke(payload).catch(() => {});
});

host.on("command.invoked", (payload) => {
  const cmd = payload && payload.commandId;
  if (cmd === "jira.search") {
    activeTab.set("jira");
    selectedIssue.set(null);
    runJiraSearch().catch(() => {});
  } else if (cmd === "confluence.search") {
    activeTab.set("confluence");
    selectedPage.set(null);
    runConfluenceSearch().catch(() => {});
  } else if (cmd === "jira.send-to-agent") {
    if (activeTab() === "confluence" && selectedPage()) {
      sendActivePageToAgent().catch(() => {});
    } else if (selectedIssue()) {
      sendActiveIssueToAgent().catch(() => {});
    }
  }
});

host.on("theme.changed", (payload) => {
  if (payload && typeof payload.isDark === "boolean") isDarkTheme.set(payload.isDark);
});

host.on("locale.changed", (payload) => {
  const raw = typeof payload === "string" ? payload : (payload && (payload.locale || payload.bcp47));
  if (raw) activeLocale.set(resolveLocaleKey(raw));
});

host.on("workspace.changed", (payload) => {
  if (payload && payload.projectName) workspaceName.set(String(payload.projectName));
});

host.on("settings.changed", () => {
  refreshConfigAndSecrets().catch(() => {});
});

host.on("visibility", (state) => {
  if (state !== "hidden") {
    refreshConfigAndSecrets().catch(() => {});
  }
});

// ---------------------------------------------------------------------------
// Native GPUI UI Components
// ---------------------------------------------------------------------------

const TOOL_SPECS = [
  { name: "plugin__jira-confluence-connector__search_jira_issues", desc: "JQL & project issue search (v2 Server/DC & v3 Cloud)" },
  { name: "plugin__jira-confluence-connector__get_jira_issue", desc: "Issue details, clean ADF/text body, comments & subtasks" },
  { name: "plugin__jira-confluence-connector__transition_jira_issue", desc: "Case-insensitive workflow status transition" },
  { name: "plugin__jira-confluence-connector__add_jira_comment", desc: "Post comment (auto-formatted for v2 text or Cloud v3 ADF)" },
  { name: "plugin__jira-confluence-connector__search_confluence_pages", desc: "CQL search across Confluence spaces" },
  { name: "plugin__jira-confluence-connector__get_confluence_page", desc: "Fetch Confluence page with XHTML-to-Markdown conversion" },
];

function statusChip() {
  return View({
    class: "px-2 py-0.5 rounded-full flex-row items-center gap-1",
    get style() {
      const ok = isConfigured();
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
        return { color: isConfigured() ? "#10b981" : "#f59e0b" };
      },
      children: () =>
        isConfigured()
          ? (isPrivateLan() ? t("modeLan") : t("modeCloud"))
          : t("statusSetup"),
    }),
  });
}

function renderSetupCard() {
  return View({
    class: "p-3.5 rounded-2xl bg-card border border-border flex-col gap-2",
    children: [
      Text({ class: "text-sm font-semibold text-foreground", children: () => t("setupTitle") }),
      Text({ class: "text-xs text-muted-foreground", children: () => t("setupBody") }),
      Text({ class: "text-xs text-foreground", children: () => t("setupStep1") }),
      Text({ class: "text-xs text-foreground", children: () => t("setupStep2") }),
      Text({ class: "text-xs text-foreground", children: () => t("setupStep3") }),
      View({
        class: "flex-row items-center gap-2 pt-1",
        children: Button({
          class: "h-8 px-3 rounded-lg bg-primary items-center justify-center",
          onPress: () => refreshConfigAndSecrets().then(() => { if (isConfigured()) runJiraSearch(); }),
          children: Text({
            class: "text-xs font-semibold text-primary-foreground",
            children: () => t("recheckBtn"),
          }),
        }),
      }),
    ],
  });
}

function renderJiraTab() {
  return View({
    class: "flex-1 flex-col gap-2.5",
    children: cond(
      () => !isConfigured(),
      () => renderSetupCard(),
      () =>
        cond(
          () => selectedIssue() !== null,
          () => renderJiraDetail(),
          () =>
            View({
              class: "flex-1 flex-col gap-2",
              children: [
                View({
                  class: "flex-row items-center gap-1.5",
                  children: [
                    Input({
                      class: "flex-1 h-8 px-2.5 rounded-lg border border-input bg-background text-xs text-foreground",
                      get placeholder() { return t("jqlPlaceholder"); },
                      get value() { return jqlQuery(); },
                      onChange: (ev) => jqlQuery.set(inputText(ev)),
                      onSubmit: () => runJiraSearch(),
                    }),
                    Button({
                      class: "h-8 px-3 rounded-lg bg-primary items-center justify-center",
                      onPress: () => runJiraSearch(),
                      children: Text({
                        class: "text-xs font-semibold text-primary-foreground",
                        children: () => (isBusy() ? "…" : t("searchBtn")),
                      }),
                    }),
                  ],
                }),
                Scroll({
                  class: "flex-1",
                  contentClass: "flex-col gap-1.5 pb-3",
                  children: cond(
                    () => issues().length > 0,
                    () =>
                      View({
                        class: "flex-col gap-1.5",
                        children: each(
                          () => issues(),
                          (item) =>
                            Button({
                              class: "p-2.5 rounded-xl bg-card border border-border flex-col items-start gap-1",
                              onPress: () => openIssueDetail(item().key),
                              children: [
                                View({
                                  class: "w-full flex-row items-center justify-between gap-2",
                                  children: [
                                    Text({
                                      class: "text-[11px] font-semibold text-primary",
                                      children: () => item().key,
                                    }),
                                    Text({
                                      class: "text-[10.5px] text-muted-foreground",
                                      children: () => item().status + (item().priority ? " · " + item().priority : ""),
                                    }),
                                  ],
                                }),
                                Text({
                                  class: "text-xs font-medium text-foreground",
                                  children: () => item().summary,
                                }),
                                Text({
                                  class: "text-[10.5px] text-muted-foreground",
                                  children: () => item().assignee + (item().updated ? " · " + item().updated : ""),
                                }),
                              ],
                            }),
                          (item) => item.key,
                        ),
                      }),
                    () =>
                      Text({
                        class: "text-xs text-muted-foreground py-2",
                        children: () => t("emptyJira"),
                      }),
                  ),
                }),
              ],
            }),
        ),
    ),
  });
}

function renderJiraDetail() {
  return View({
    class: "flex-1 flex-col gap-2",
    children: [
      // Issue header & action buttons
      View({
        class: "p-3 rounded-xl bg-card border border-border flex-col gap-2",
        children: [
          View({
            class: "flex-row items-center justify-between gap-2",
            children: [
              Button({
                class: "h-7 px-2 rounded-lg bg-muted items-center justify-center",
                onPress: () => selectedIssue.set(null),
                children: Text({
                  class: "text-[11px] font-medium text-foreground",
                  children: () => t("backToListBtn"),
                }),
              }),
              Text({
                class: "text-[11px] font-semibold text-primary",
                children: () => {
                  const iss = selectedIssue();
                  return iss ? iss.key + " · " + iss.status : "";
                },
              }),
            ],
          }),
          Text({
            class: "text-sm font-semibold text-foreground",
            children: () => (selectedIssue() ? selectedIssue().summary : ""),
          }),
          Text({
            class: "text-[11px] text-muted-foreground",
            children: () => {
              const iss = selectedIssue();
              if (!iss) return "";
              return (iss.issueType || "Issue") + " · " + (iss.priority || "Normal") + " · " + iss.assignee;
            },
          }),
          View({
            class: "flex-row flex-wrap items-center gap-1.5",
            children: [
              Button({
                class: "h-7 px-2.5 rounded-lg bg-primary items-center justify-center",
                onPress: () => sendActiveIssueToAgent(),
                children: Text({
                  class: "text-[11px] font-semibold text-primary-foreground",
                  children: () => t("sendToAgentBtn"),
                }),
              }),
              cond(
                () => Boolean(selectedIssue() && selectedIssue().url && selectedIssue().url.startsWith("https://")),
                () =>
                  Button({
                    class: "h-7 px-2.5 rounded-lg bg-secondary items-center justify-center",
                    onPress: () => {
                      const iss = selectedIssue();
                      if (iss && iss.url && iss.url.startsWith("https://")) host.openUrl(iss.url);
                    },
                    children: Text({
                      class: "text-[11px] font-medium text-secondary-foreground",
                      children: () => t("openExternalBtn"),
                    }),
                  }),
                () => null,
              ),
            ],
          }),
        ],
      }),

      // Transition bar
      View({
        class: "flex-row items-center gap-1.5",
        children: [
          Input({
            class: "flex-1 h-8 px-2.5 rounded-lg border border-input bg-background text-xs text-foreground",
            get placeholder() { return t("transitionPlaceholder"); },
            get value() { return transitionDraft(); },
            onChange: (ev) => transitionDraft.set(inputText(ev)),
            onSubmit: () => submitJiraTransition(),
          }),
          Button({
            class: "h-8 px-2.5 rounded-lg bg-secondary items-center justify-center",
            onPress: () => submitJiraTransition(),
            children: Text({
              class: "text-xs font-medium text-secondary-foreground",
              children: () => t("transitionBtn"),
            }),
          }),
        ],
      }),

      // Scrollable Description, Subtasks & Comments
      Scroll({
        class: "flex-1 rounded-xl bg-card border border-border",
        contentClass: "p-3 flex-col gap-3",
        children: [
          Text({ class: "text-[11px] font-semibold text-muted-foreground", children: () => t("descriptionHeading") }),
          TextView({
            get markdown() {
              const iss = selectedIssue();
              return (iss && iss.description) || "_(No description)_";
            },
          }),
          cond(
            () => Boolean(selectedIssue() && selectedIssue().subtasks && selectedIssue().subtasks.length > 0),
            () =>
              View({
                class: "flex-col gap-1",
                children: [
                  Text({ class: "text-[11px] font-semibold text-muted-foreground", children: () => t("subtasksHeading") }),
                  View({
                    class: "flex-col gap-0.5",
                    children: each(
                      () => (selectedIssue() ? selectedIssue().subtasks : []),
                      (st) =>
                        Text({
                          class: "text-xs text-foreground",
                          children: () => "• " + st().key + " [" + st().status + "] " + st().summary,
                        }),
                      (st) => st.key,
                    ),
                  }),
                ],
              }),
            () => null,
          ),
          Text({ class: "text-[11px] font-semibold text-muted-foreground", children: () => t("commentsHeading") }),
          cond(
            () => Boolean(selectedIssue() && selectedIssue().comments && selectedIssue().comments.length > 0),
            () =>
              View({
                class: "flex-col gap-1.5",
                children: each(
                  () => (selectedIssue() ? selectedIssue().comments : []),
                  (c) =>
                    View({
                      class: "p-2 rounded-lg bg-background border border-border flex-col gap-0.5",
                      children: [
                        Text({
                          class: "text-[10.5px] font-semibold text-muted-foreground",
                          children: () => c().author + " · " + c().created,
                        }),
                        Text({
                          class: "text-xs text-foreground",
                          children: () => c().body,
                        }),
                      ],
                    }),
                  (c) => c.id || c.created,
                ),
              }),
            () => Text({ class: "text-xs text-muted-foreground", children: () => t("noComments") }),
          ),
        ],
      }),

      // Add Comment Box
      View({
        class: "flex-row items-center gap-1.5",
        children: [
          Input({
            class: "flex-1 h-8 px-2.5 rounded-lg border border-input bg-background text-xs text-foreground",
            get placeholder() { return t("commentPlaceholder"); },
            get value() { return commentDraft(); },
            onChange: (ev) => commentDraft.set(inputText(ev)),
            onSubmit: () => submitJiraComment(),
          }),
          Button({
            class: "h-8 px-3 rounded-lg bg-primary items-center justify-center",
            onPress: () => submitJiraComment(),
            children: Text({
              class: "text-xs font-semibold text-primary-foreground",
              children: () => t("postCommentBtn"),
            }),
          }),
        ],
      }),
    ],
  });
}

function renderConfluenceTab() {
  return View({
    class: "flex-1 flex-col gap-2.5",
    children: cond(
      () => !isConfigured(),
      () => renderSetupCard(),
      () =>
        cond(
          () => selectedPage() !== null,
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
                        Button({
                          class: "h-7 px-2 rounded-lg bg-muted items-center justify-center",
                          onPress: () => selectedPage.set(null),
                          children: Text({
                            class: "text-[11px] font-medium text-foreground",
                            children: () => t("backToListBtn"),
                          }),
                        }),
                        Text({
                          class: "text-[11px] text-muted-foreground",
                          children: () => {
                            const p = selectedPage();
                            return p ? (p.spaceKey || "SPACE") + " · v" + p.version : "";
                          },
                        }),
                      ],
                    }),
                    Text({
                      class: "text-sm font-semibold text-foreground",
                      children: () => (selectedPage() ? selectedPage().title : ""),
                    }),
                    View({
                      class: "flex-row items-center gap-1.5",
                      children: [
                        Button({
                          class: "h-7 px-2.5 rounded-lg bg-primary items-center justify-center",
                          onPress: () => sendActivePageToAgent(),
                          children: Text({
                            class: "text-[11px] font-semibold text-primary-foreground",
                            children: () => t("sendToAgentBtn"),
                          }),
                        }),
                        cond(
                          () => Boolean(selectedPage() && selectedPage().url && selectedPage().url.startsWith("https://")),
                          () =>
                            Button({
                              class: "h-7 px-2.5 rounded-lg bg-secondary items-center justify-center",
                              onPress: () => {
                                const p = selectedPage();
                                if (p && p.url && p.url.startsWith("https://")) host.openUrl(p.url);
                              },
                              children: Text({
                                class: "text-[11px] font-medium text-secondary-foreground",
                                children: () => t("openExternalBtn"),
                              }),
                            }),
                          () => null,
                        ),
                      ],
                    }),
                  ],
                }),
                Scroll({
                  class: "flex-1 rounded-xl bg-card border border-border",
                  contentClass: "p-3",
                  children: TextView({
                    get markdown() {
                      const p = selectedPage();
                      return (p && p.markdown) || "_(Empty Confluence page)_";
                    },
                  }),
                }),
              ],
            }),
          () =>
            View({
              class: "flex-1 flex-col gap-2",
              children: [
                View({
                  class: "flex-row items-center gap-1.5",
                  children: [
                    Input({
                      class: "flex-1 h-8 px-2.5 rounded-lg border border-input bg-background text-xs text-foreground",
                      get placeholder() { return t("cqlPlaceholder"); },
                      get value() { return cqlQuery(); },
                      onChange: (ev) => cqlQuery.set(inputText(ev)),
                      onSubmit: () => runConfluenceSearch(),
                    }),
                    Button({
                      class: "h-8 px-3 rounded-lg bg-primary items-center justify-center",
                      onPress: () => runConfluenceSearch(),
                      children: Text({
                        class: "text-xs font-semibold text-primary-foreground",
                        children: () => (isBusy() ? "…" : t("searchBtn")),
                      }),
                    }),
                  ],
                }),
                Scroll({
                  class: "flex-1",
                  contentClass: "flex-col gap-1.5 pb-3",
                  children: cond(
                    () => confPages().length > 0,
                    () =>
                      View({
                        class: "flex-col gap-1.5",
                        children: each(
                          () => confPages(),
                          (page) =>
                            Button({
                              class: "p-2.5 rounded-xl bg-card border border-border flex-col items-start gap-0.5",
                              onPress: () => openConfluencePage(page().id),
                              children: [
                                Text({
                                  class: "text-xs font-semibold text-foreground",
                                  children: () => page().title,
                                }),
                                Text({
                                  class: "text-[10.5px] text-muted-foreground",
                                  children: () =>
                                    (page().spaceKey || "SPACE") +
                                    " · v" +
                                    page().version +
                                    (page().updated ? " · " + page().updated : ""),
                                }),
                              ],
                            }),
                          (page) => page.id,
                        ),
                      }),
                    () =>
                      Text({
                        class: "text-xs text-muted-foreground py-2",
                        children: () => t("emptyConfluence"),
                      }),
                  ),
                }),
              ],
            }),
        ),
    ),
  });
}

function kvRow(labelFn, valueFn) {
  return View({
    class: "flex-row items-center justify-between gap-2",
    children: [
      Text({ class: "text-[11px] text-muted-foreground", children: labelFn }),
      Text({ class: "text-[11px] font-medium text-foreground", children: valueFn }),
    ],
  });
}

function renderToolsTab() {
  return Scroll({
    class: "flex-1",
    contentClass: "flex-col gap-2.5 pb-3",
    children: [
      // Connection Status Card
      View({
        class: "p-3 rounded-xl bg-card border border-border flex-col gap-1.5",
        children: [
          View({
            class: "flex-row items-center justify-between gap-2",
            children: [
              Text({ class: "text-xs font-semibold text-foreground", children: () => t("connCardTitle") }),
              Button({
                class: "h-7 px-2.5 rounded-lg bg-primary items-center justify-center",
                onPress: () => testConnection(),
                children: Text({
                  class: "text-[11px] font-semibold text-primary-foreground",
                  children: () => (isBusy() ? "…" : t("testConnBtn")),
                }),
              }),
            ],
          }),
          kvRow(
            () => t("labelDeployment"),
            () => (isPrivateLan() ? t("modeLan") + " (server_dc)" : t("modeCloud") + " (cloud)"),
          ),
          kvRow(() => t("labelJiraHost"), () => jiraBaseUrl() || t("notConfigured")),
          kvRow(() => t("labelConfHost"), () => confluenceBaseUrl() || t("notConfigured")),
          kvRow(() => t("labelToken"), () => (hasJiraToken() ? t("configured") : t("notConfigured"))),
          kvRow(() => t("labelBasic"), () => (hasBasicAuth() ? t("configured") : t("notConfigured"))),
          kvRow(() => t("labelProject"), () => defaultProjectKey() || "—"),
          kvRow(() => t("labelSpace"), () => defaultConfluenceSpace() || "—"),
          cond(
            () => Boolean(probeMessage()),
            () =>
              Text({
                class: "text-[11px] font-medium pt-1",
                style: { color: "#10b981" },
                children: () => probeMessage(),
              }),
            () => null,
          ),
          Text({
            class: "text-[10.5px] text-muted-foreground pt-1",
            children: () => t("securityNote"),
          }),
        ],
      }),

      // Agent Tools Inventory
      Text({ class: "text-xs font-semibold text-foreground", children: () => t("toolsHeading") }),
      Text({ class: "text-[11px] text-muted-foreground", children: () => t("toolsSub") }),
      ...TOOL_SPECS.map((tool) =>
        View({
          class: "p-2.5 rounded-xl bg-card border border-border flex-col gap-0.5",
          children: [
            Text({ class: "text-[11px] font-semibold text-foreground", children: tool.name }),
            Text({ class: "text-[11px] text-muted-foreground", children: tool.desc }),
          ],
        }),
      ),

      // Recent Calls Log
      Text({ class: "text-xs font-semibold text-foreground pt-1", children: () => t("recentCallsHeading") }),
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
                      children: () => entry().at + " · " + entry().toolName,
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
        () => Text({ class: "text-xs text-muted-foreground", children: () => t("noCallsYet") }),
      ),
    ],
  });
}

function App() {
  const tabs = [
    { id: "jira", label: () => t("tabJira") },
    { id: "confluence", label: () => t("tabConfluence") },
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
              Text({ class: "text-sm font-semibold text-foreground", children: () => t("appTitle") }),
              statusChip(),
            ],
          }),
          View({
            class: "flex-row items-center gap-1.5",
            children: [
              Button({
                class: "h-7 px-2 rounded-lg bg-muted items-center justify-center",
                onPress: () => activeLocale.set(activeLocale() === "zh-CN" ? "en" : "zh-CN"),
                children: Text({
                  class: "text-[11px] font-medium text-foreground",
                  children: () => t("langToggle"),
                }),
              }),
              Button({
                class: "h-7 px-2 rounded-lg bg-muted items-center justify-center",
                onPress: () =>
                  refreshConfigAndSecrets().then(() => {
                    if (!isConfigured()) return;
                    if (activeTab() === "confluence") runConfluenceSearch();
                    else if (activeTab() === "jira") runJiraSearch();
                  }),
                children: Text({
                  class: "text-[11px] font-medium text-foreground",
                  children: () => t("refreshBtn"),
                }),
              }),
            ],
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
              children: () => t("errPrefix") + ": " + statusError(),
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
            onPress: () => {
              activeTab.set(tab.id);
              if (tab.id === "confluence" && confPages().length === 0 && isConfigured()) {
                runConfluenceSearch().catch(() => {});
              }
            },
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

      // Tab Content
      cond(
        () => activeTab() === "jira",
        () => renderJiraTab(),
        () =>
          cond(
            () => activeTab() === "confluence",
            () => renderConfluenceTab(),
            () => renderToolsTab(),
          ),
      ),
    ],
  });
}

mount(() => App());
hydrateFromHost().catch(() => {});

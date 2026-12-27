import { host, vibex } from "@vibex-ai/api";

// Official Vibex Jira & Confluence Connector — Headless Warm QuickJS Worker
// Handles all 6 pure-JS Agent Tools on both Desktop and headless vibex-server,
// with Jira v2/v3 ADF conversion, Confluence XHTML-to-Markdown conversion,
// and an in-memory warm-pool TTL query cache.

const KV_TOOL_LOG_KEY = "jira_confluence:tool_log:v1";
const CACHE_TTL_MS = 30_000;
const CACHE_MAX_ENTRIES = 64;

const queryCache = new Map();

function cacheGet(key) {
  const entry = queryCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    queryCache.delete(key);
    return null;
  }
  return entry.value;
}

function cacheSet(key, value) {
  if (queryCache.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = queryCache.keys().next().value;
    if (oldestKey !== undefined) queryCache.delete(oldestKey);
  }
  queryCache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

function cacheClear() {
  queryCache.clear();
}

// ---------------------------------------------------------------------------
// Settings, Deployment Detection & Keychain-Backed Auth Headers
// ---------------------------------------------------------------------------

function trimTrailingSlashes(raw) {
  let out = String(raw || "").trim();
  while (out.endsWith("/")) {
    out = out.slice(0, -1);
  }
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

async function loadConfig() {
  const [settingsRes, tokenRes, basicRes] = await Promise.allSettled([
    vibex.app.settings(),
    vibex.secrets.has("jiraToken"),
    vibex.secrets.has("atlassianBasicAuth"),
  ]);

  const values =
    settingsRes.status === "fulfilled" && settingsRes.value && settingsRes.value.values
      ? settingsRes.value.values
      : {};

  const jiraBaseUrl = trimTrailingSlashes(values.jiraBaseUrl || "");
  const jiraHost = extractHostLabel(jiraBaseUrl).toLowerCase();
  const isAtlassianCloudHost = jiraHost.endsWith(".atlassian.net");
  const rawMode = String(values.deploymentMode || "").trim();
  const deploymentMode =
    rawMode === "cloud" || rawMode === "server_dc"
      ? rawMode
      : isAtlassianCloudHost
        ? "cloud"
        : "server_dc";

  let confluenceBaseUrl = trimTrailingSlashes(values.confluenceBaseUrl || "");
  if (!confluenceBaseUrl && jiraBaseUrl) {
    confluenceBaseUrl =
      deploymentMode === "cloud" || isAtlassianCloudHost
        ? jiraBaseUrl + "/wiki"
        : jiraBaseUrl;
  }

  const hasJiraToken = Boolean(
    tokenRes.status === "fulfilled" &&
      tokenRes.value &&
      (tokenRes.value.configured || tokenRes.value.has),
  );
  const hasBasicAuth = Boolean(
    basicRes.status === "fulfilled" &&
      basicRes.value &&
      (basicRes.value.configured || basicRes.value.has),
  );

  return {
    deploymentMode,
    jiraBaseUrl,
    confluenceBaseUrl,
    defaultProjectKey: String(values.defaultProjectKey || "").trim(),
    defaultConfluenceSpace: String(values.defaultConfluenceSpace || "").trim(),
    hasJiraToken,
    hasBasicAuth,
    isAtlassianCloudHost,
  };
}

function buildAuthHeader(cfg) {
  if (cfg.deploymentMode === "cloud") {
    if (cfg.hasBasicAuth) return "Basic ${secret:atlassianBasicAuth}";
    if (cfg.hasJiraToken) return "Bearer ${secret:jiraToken}";
    throw new Error(
      "Missing Atlassian Cloud credentials. Configure `atlassianBasicAuth` (Base64 email:api_token) or `jiraToken` in Config Center -> Plugins -> Jira & Confluence Connector -> Settings.",
    );
  }
  if (cfg.hasJiraToken) return "Bearer ${secret:jiraToken}";
  if (cfg.hasBasicAuth) return "Basic ${secret:atlassianBasicAuth}";
  throw new Error(
    "Missing Jira/Confluence PAT. Configure `jiraToken` in Config Center -> Plugins -> Jira & Confluence Connector -> Settings.",
  );
}

function formatHttpError(res, fallback) {
  if (!res) return fallback || "HTTP request returned no response";
  const j = res.json;
  if (j && typeof j === "object") {
    if (Array.isArray(j.errorMessages) && j.errorMessages.length > 0) {
      return "HTTP " + res.status + ": " + j.errorMessages.join("; ");
    }
    if (j.errors && typeof j.errors === "object") {
      const entries = Object.entries(j.errors).map(([k, v]) => k + ": " + String(v));
      if (entries.length > 0) return "HTTP " + res.status + ": " + entries.join("; ");
    }
    if (typeof j.message === "string" && j.message.trim()) {
      return "HTTP " + res.status + ": " + j.message.trim();
    }
  }
  const snippet = res.body ? String(res.body).slice(0, 220).trim() : "";
  return "HTTP " + res.status + (snippet ? ": " + snippet : "");
}

async function atlassianRequest(cfg, method, url, body) {
  const authHeader = buildAuthHeader(cfg);
  const req = {
    method,
    url,
    headers: {
      Authorization: authHeader,
      Accept: "application/json",
    },
  };
  if (body !== undefined && body !== null) {
    req.headers["Content-Type"] = "application/json";
    req.body = body;
  }
  const res = await vibex.http.request(req);
  return res;
}

// ---------------------------------------------------------------------------
// Atlassian Document Format (ADF) <-> Clean Markdown / Text Converters
// ---------------------------------------------------------------------------

function applyTextMarks(text, marks) {
  if (!Array.isArray(marks) || marks.length === 0) return text;
  let out = text;
  for (const mark of marks) {
    if (!mark || !mark.type) continue;
    if (mark.type === "code") {
      out = "`" + out + "`";
    } else if (mark.type === "strong") {
      out = "**" + out + "**";
    } else if (mark.type === "em") {
      out = "*" + out + "*";
    } else if (mark.type === "strike") {
      out = "~~" + out + "~~";
    } else if (mark.type === "link" && mark.attrs && mark.attrs.href) {
      out = "[" + out + "](" + String(mark.attrs.href) + ")";
    }
  }
  return out;
}

function adfNodeToMarkdown(node, depth) {
  if (!node) return "";
  if (typeof node === "string") return node;
  if (Array.isArray(node)) {
    return node.map((child) => adfNodeToMarkdown(child, depth)).join("");
  }
  const type = String(node.type || "");
  const children = Array.isArray(node.content) ? node.content : [];
  const attrs = node.attrs && typeof node.attrs === "object" ? node.attrs : {};

  switch (type) {
    case "doc":
      return children
        .map((c) => adfNodeToMarkdown(c, depth))
        .filter((s) => s.trim().length > 0)
        .join("\n\n");
    case "text":
      return applyTextMarks(String(node.text || ""), node.marks);
    case "hardBreak":
      return "\n";
    case "paragraph":
      return children.map((c) => adfNodeToMarkdown(c, depth)).join("");
    case "heading": {
      const level = Math.min(6, Math.max(1, Number(attrs.level) || 2));
      const inner = children.map((c) => adfNodeToMarkdown(c, depth)).join("").trim();
      return "#".repeat(level) + " " + inner;
    }
    case "bulletList":
      return children
        .map((item) => {
          const text = adfNodeToMarkdown(item, depth + 1).trim();
          const indent = "  ".repeat(Math.max(0, depth));
          return indent + "- " + text.split("\n").join("\n" + indent + "  ");
        })
        .join("\n");
    case "orderedList":
      return children
        .map((item, idx) => {
          const text = adfNodeToMarkdown(item, depth + 1).trim();
          const indent = "  ".repeat(Math.max(0, depth));
          return indent + (idx + 1) + ". " + text.split("\n").join("\n" + indent + "   ");
        })
        .join("\n");
    case "listItem":
      return children
        .map((c) => adfNodeToMarkdown(c, depth))
        .filter((s) => s.trim().length > 0)
        .join("\n");
    case "codeBlock": {
      const lang = attrs.language ? String(attrs.language) : "";
      const code = children.map((c) => adfNodeToMarkdown(c, depth)).join("");
      return "```" + lang + "\n" + code + "\n```";
    }
    case "blockquote": {
      const inner = children
        .map((c) => adfNodeToMarkdown(c, depth))
        .filter((s) => s.trim().length > 0)
        .join("\n");
      return inner
        .split("\n")
        .map((line) => "> " + line)
        .join("\n");
    }
    case "panel": {
      const label = attrs.panelType ? String(attrs.panelType).toUpperCase() : "NOTE";
      const inner = children
        .map((c) => adfNodeToMarkdown(c, depth))
        .filter((s) => s.trim().length > 0)
        .join("\n");
      return "> **" + label + ":** " + inner.split("\n").join("\n> ");
    }
    case "rule":
      return "---";
    case "mention":
      return String(attrs.text || ("@" + (attrs.id || "user")));
    case "emoji":
      return String(attrs.text || attrs.shortName || "");
    case "status":
      return "[" + String(attrs.text || "STATUS") + "]";
    case "inlineCard":
    case "blockCard":
      return attrs.url ? String(attrs.url) : "";
    case "table": {
      const rows = children.map((row) => adfNodeToMarkdown(row, depth)).filter(Boolean);
      if (rows.length === 0) return "";
      if (rows.length === 1) return rows[0];
      const firstCols = Math.max(1, rows[0].split("|").length - 2);
      const sep = "| " + Array(firstCols).fill("---").join(" | ") + " |";
      return [rows[0], sep, ...rows.slice(1)].join("\n");
    }
    case "tableRow": {
      const cells = children.map((cell) =>
        adfNodeToMarkdown(cell, depth).split("\n").join(" ").trim(),
      );
      return "| " + cells.join(" | ") + " |";
    }
    case "tableHeader":
    case "tableCell":
      return children.map((c) => adfNodeToMarkdown(c, depth)).join(" ");
    default:
      return children.map((c) => adfNodeToMarkdown(c, depth)).join("");
  }
}

function adfToText(raw) {
  if (raw === null || raw === undefined) return "";
  if (typeof raw === "string") return raw.trim();
  if (typeof raw === "object") {
    return adfNodeToMarkdown(raw, 0).trim();
  }
  return String(raw).trim();
}

function textToAdf(rawText) {
  const normalized = String(rawText || "").split("\r\n").join("\n");
  const lines = normalized.split("\n");
  const content = [];
  let inCode = false;
  let codeLang = "";
  let codeBuf = [];
  let bulletItems = [];

  function flushBullets() {
    if (bulletItems.length === 0) return;
    content.push({
      type: "bulletList",
      content: bulletItems.map((itemText) => ({
        type: "listItem",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: itemText }],
          },
        ],
      })),
    });
    bulletItems = [];
  }

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith("```")) {
      flushBullets();
      if (!inCode) {
        inCode = true;
        codeLang = trimmed.slice(3).trim();
        codeBuf = [];
      } else {
        inCode = false;
        const block = {
          type: "codeBlock",
          content: [{ type: "text", text: codeBuf.join("\n") }],
        };
        if (codeLang) block.attrs = { language: codeLang };
        content.push(block);
      }
      continue;
    }
    if (inCode) {
      codeBuf.push(rawLine);
      continue;
    }
    if (!trimmed) {
      flushBullets();
      continue;
    }
    if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      bulletItems.push(trimmed.slice(2).trim());
      continue;
    }
    flushBullets();
    if (trimmed.startsWith("### ")) {
      content.push({
        type: "heading",
        attrs: { level: 3 },
        content: [{ type: "text", text: trimmed.slice(4).trim() }],
      });
    } else if (trimmed.startsWith("## ")) {
      content.push({
        type: "heading",
        attrs: { level: 2 },
        content: [{ type: "text", text: trimmed.slice(3).trim() }],
      });
    } else if (trimmed.startsWith("# ")) {
      content.push({
        type: "heading",
        attrs: { level: 1 },
        content: [{ type: "text", text: trimmed.slice(2).trim() }],
      });
    } else {
      content.push({
        type: "paragraph",
        content: [{ type: "text", text: trimmed }],
      });
    }
  }
  flushBullets();
  if (inCode && codeBuf.length > 0) {
    content.push({
      type: "codeBlock",
      content: [{ type: "text", text: codeBuf.join("\n") }],
    });
  }
  if (content.length === 0) {
    content.push({
      type: "paragraph",
      content: [{ type: "text", text: " " }],
    });
  }
  return {
    type: "doc",
    version: 1,
    content,
  };
}

// ---------------------------------------------------------------------------
// Confluence XHTML Storage Format -> Clean Readable Markdown
// ---------------------------------------------------------------------------

function decodeHtmlEntities(input) {
  let out = String(input || "");
  out = out.split("&nbsp;").join(" ");
  out = out.split("&lt;").join("<");
  out = out.split("&gt;").join(">");
  out = out.split("&quot;").join('"');
  out = out.split("&#39;").join("'");
  out = out.split("&apos;").join("'");
  out = out.split("&mdash;").join("—");
  out = out.split("&ndash;").join("–");
  out = out.split("&hellip;").join("…");
  out = out.replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
    const code = parseInt(hex, 16);
    return Number.isFinite(code) ? String.fromCodePoint(code) : "";
  });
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

  // 1. Preserve Confluence code macros before generic tag stripping.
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

  // 2. Convert Confluence info/note/warning/tip callout macros into blockquotes.
  const panelMacroRe = new RegExp(
    "<ac:structured-macro[^>]*ac:name=[\"'](info|note|warning|tip)[\"'][^>]*>([\\s\\S]*?)<\\/ac:structured-macro>",
    "gi",
  );
  s = s.replace(panelMacroRe, (_full, kind, inner) => {
    const cleaned = stripTagsSimple(inner).trim();
    if (!cleaned) return "";
    const lines = cleaned.split("\n").map((line) => "> " + line.trim()).join("\n");
    return "\n> **" + String(kind).toUpperCase() + "**\n" + lines + "\n\n";
  });

  // 3. Preserve <pre> blocks.
  s = s.replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, (_m, inner) => {
    const token = "@@CODEBLOCK_" + codeBlocks.length + "@@";
    codeBlocks.push("\n```\n" + stripTagsSimple(inner).trimEnd() + "\n```\n");
    return token;
  });

  // 4. Convert headings h1-h6.
  for (let level = 1; level <= 6; level += 1) {
    const re = new RegExp("<h" + level + "[^>]*>([\\s\\S]*?)<\\/h" + level + ">", "gi");
    s = s.replace(re, (_m, inner) => {
      const txt = stripTagsSimple(inner).trim();
      return txt ? "\n\n" + "#".repeat(level) + " " + txt + "\n\n" : "";
    });
  }

  // 5. Convert HTML tables into Markdown tables.
  s = s.replace(/<table[^>]*>([\s\S]*?)<\/table>/gi, (_m, tableInner) => {
    const rows = [];
    const trRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
    let trMatch;
    while ((trMatch = trRe.exec(tableInner)) !== null) {
      const cells = [];
      const cellRe = /<(?:th|td)[^>]*>([\s\S]*?)<\/(?:th|td)>/gi;
      let cellMatch;
      while ((cellMatch = cellRe.exec(trMatch[1])) !== null) {
        const val = stripTagsSimple(cellMatch[1]).replace(/\s+/g, " ").trim();
        cells.push(val.split("|").join("\\|"));
      }
      if (cells.length > 0) rows.push(cells);
    }
    if (rows.length === 0) return "";
    const colCount = rows.reduce((max, r) => Math.max(max, r.length), 1);
    const padRow = (r) => {
      const padded = r.slice();
      while (padded.length < colCount) padded.push("");
      return "| " + padded.join(" | ") + " |";
    };
    const sep = "| " + Array(colCount).fill("---").join(" | ") + " |";
    const outRows = [padRow(rows[0]), sep, ...rows.slice(1).map(padRow)];
    return "\n\n" + outRows.join("\n") + "\n\n";
  });

  // 6. Convert links, inline formatting, lists, blockquotes, and breaks.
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
  s = s.replace(/<(?:em|i)[^>]*>([\s\S]*?)<\/(?:em|i)>/gi, (_m, inner) => {
    const txt = stripTagsSimple(inner).trim();
    return txt ? "*" + txt + "*" : "";
  });
  s = s.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_m, inner) => {
    const txt = stripTagsSimple(inner).trim();
    return txt ? "`" + txt + "`" : "";
  });
  s = s.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_m, inner) => {
    const txt = stripTagsSimple(inner).trim();
    if (!txt) return "";
    return "\n" + txt.split("\n").map((l) => "> " + l.trim()).join("\n") + "\n\n";
  });
  s = s.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_m, inner) => {
    const txt = stripTagsSimple(inner).replace(/\s+/g, " ").trim();
    return txt ? "\n- " + txt : "";
  });
  s = s.replace(/<hr[^>]*\/?>/gi, "\n\n---\n\n");
  s = s.replace(/<br[^>]*\/?>/gi, "\n");
  s = s.replace(/<\/(?:p|div|ul|ol|section|article)>/gi, "\n\n");

  // 7. Strip remaining XML/HTML tags and decode entities.
  s = stripTagsSimple(s);

  // 8. Restore fenced code blocks.
  for (let i = 0; i < codeBlocks.length; i += 1) {
    s = s.split("@@CODEBLOCK_" + i + "@@").join(codeBlocks[i]);
  }

  // 9. Collapse excess blank lines.
  const cleanLines = s.split("\n").map((line) => line.trimEnd());
  const compact = [];
  let blankRun = 0;
  for (const line of cleanLines) {
    if (line.trim() === "") {
      blankRun += 1;
      if (blankRun <= 2) compact.push("");
    } else {
      blankRun = 0;
      compact.push(line);
    }
  }
  return compact.join("\n").trim();
}

// ---------------------------------------------------------------------------
// Core Jira & Confluence Operations
// ---------------------------------------------------------------------------

function normalizeIssueKey(raw) {
  return String(raw || "").trim().toUpperCase();
}

function escapeCqlLiteral(raw) {
  return String(raw || "")
    .trim()
    .split("\\")
    .join("\\\\")
    .split('"')
    .join('\\"');
}

function summarizeIssue(item, jiraBaseUrl) {
  const fields = item && item.fields && typeof item.fields === "object" ? item.fields : {};
  const key = String((item && item.key) || "");
  return {
    id: String((item && item.id) || ""),
    key,
    summary: String(fields.summary || ""),
    status: fields.status && fields.status.name ? String(fields.status.name) : "",
    priority: fields.priority && fields.priority.name ? String(fields.priority.name) : "",
    issueType: fields.issuetype && fields.issuetype.name ? String(fields.issuetype.name) : "",
    assignee:
      fields.assignee && (fields.assignee.displayName || fields.assignee.name)
        ? String(fields.assignee.displayName || fields.assignee.name)
        : "Unassigned",
    updated: String(fields.updated || "").slice(0, 10),
    url: jiraBaseUrl && key ? jiraBaseUrl + "/browse/" + key : "",
  };
}

async function searchJiraIssues(args) {
  const cfg = await loadConfig();
  if (!cfg.jiraBaseUrl) {
    throw new Error("jiraBaseUrl is not configured in plugin Settings.");
  }
  const projectKey = String((args && args.projectKey) || cfg.defaultProjectKey || "").trim();
  const maxResults = Math.min(50, Math.max(1, Number(args && args.maxResults) || 15));
  let jql = String((args && args.jql) || "").trim();
  if (!jql) {
    jql = projectKey
      ? 'project = "' + escapeCqlLiteral(projectKey) + '" ORDER BY updated DESC'
      : "ORDER BY updated DESC";
  } else if (projectKey && !jql.toLowerCase().includes("project")) {
    jql = 'project = "' + escapeCqlLiteral(projectKey) + '" AND (' + jql + ")";
  }

  const cacheKey = "jira:search:" + cfg.deploymentMode + ":" + cfg.jiraBaseUrl + ":" + jql + ":" + maxResults;
  const cached = cacheGet(cacheKey);
  if (cached) return { ...cached, cached: true };

  const fields = ["summary", "status", "priority", "issuetype", "assignee", "updated"];
  let res;
  if (cfg.deploymentMode === "cloud") {
    res = await atlassianRequest(cfg, "POST", cfg.jiraBaseUrl + "/rest/api/3/search/jql", {
      jql,
      maxResults,
      fields,
    });
    if (!res || res.status === 404 || res.status === 410) {
      res = await atlassianRequest(cfg, "POST", cfg.jiraBaseUrl + "/rest/api/3/search", {
        jql,
        maxResults,
        fields,
      });
    }
  } else {
    res = await atlassianRequest(cfg, "POST", cfg.jiraBaseUrl + "/rest/api/2/search", {
      jql,
      maxResults,
      fields,
    });
  }

  if (!res || !res.ok) {
    throw new Error(formatHttpError(res, "Failed to search Jira issues"));
  }
  const data = res.json || {};
  const rawIssues = Array.isArray(data.issues) ? data.issues : [];
  const issues = rawIssues.map((it) => summarizeIssue(it, cfg.jiraBaseUrl));
  const output = {
    deploymentMode: cfg.deploymentMode,
    jql,
    total: typeof data.total === "number" ? data.total : issues.length,
    count: issues.length,
    issues,
  };
  cacheSet(cacheKey, output);
  return output;
}

async function getJiraIssue(args) {
  const cfg = await loadConfig();
  if (!cfg.jiraBaseUrl) {
    throw new Error("jiraBaseUrl is not configured in plugin Settings.");
  }
  const issueKey = normalizeIssueKey(args && args.issueKey);
  if (!issueKey) throw new Error("issueKey is required (e.g. PROJ-123).");

  const cacheKey = "jira:issue:" + cfg.deploymentMode + ":" + cfg.jiraBaseUrl + ":" + issueKey;
  const cached = cacheGet(cacheKey);
  if (cached) return { ...cached, cached: true };

  const apiBase = cfg.deploymentMode === "cloud" ? "/rest/api/3" : "/rest/api/2";
  const url =
    cfg.jiraBaseUrl +
    apiBase +
    "/issue/" +
    encodeURIComponent(issueKey) +
    "?fields=summary,status,priority,issuetype,assignee,reporter,description,comment,subtasks,labels,created,updated";

  const res = await atlassianRequest(cfg, "GET", url);
  if (!res || !res.ok) {
    throw new Error(formatHttpError(res, "Failed to fetch Jira issue " + issueKey));
  }
  const data = res.json || {};
  const fields = data.fields && typeof data.fields === "object" ? data.fields : {};
  const rawComments =
    fields.comment && Array.isArray(fields.comment.comments) ? fields.comment.comments : [];
  const comments = rawComments.slice(-20).map((c) => ({
    id: String(c.id || ""),
    author:
      c.author && (c.author.displayName || c.author.name)
        ? String(c.author.displayName || c.author.name)
        : "Unknown",
    created: String(c.created || "").slice(0, 19).replace("T", " "),
    body: adfToText(c.body),
  }));
  const rawSubtasks = Array.isArray(fields.subtasks) ? fields.subtasks : [];
  const subtasks = rawSubtasks.map((st) => ({
    key: String(st.key || ""),
    summary: String((st.fields && st.fields.summary) || ""),
    status: String((st.fields && st.fields.status && st.fields.status.name) || ""),
  }));

  const result = {
    deploymentMode: cfg.deploymentMode,
    id: String(data.id || ""),
    key: String(data.key || issueKey),
    summary: String(fields.summary || ""),
    status: fields.status && fields.status.name ? String(fields.status.name) : "",
    priority: fields.priority && fields.priority.name ? String(fields.priority.name) : "",
    issueType: fields.issuetype && fields.issuetype.name ? String(fields.issuetype.name) : "",
    assignee:
      fields.assignee && (fields.assignee.displayName || fields.assignee.name)
        ? String(fields.assignee.displayName || fields.assignee.name)
        : "Unassigned",
    reporter:
      fields.reporter && (fields.reporter.displayName || fields.reporter.name)
        ? String(fields.reporter.displayName || fields.reporter.name)
        : "",
    labels: Array.isArray(fields.labels) ? fields.labels.map(String) : [],
    created: String(fields.created || "").slice(0, 10),
    updated: String(fields.updated || "").slice(0, 10),
    url: cfg.jiraBaseUrl + "/browse/" + encodeURIComponent(String(data.key || issueKey)),
    description: adfToText(fields.description),
    comments,
    subtasks,
  };
  cacheSet(cacheKey, result);
  return result;
}

async function transitionJiraIssue(args) {
  const cfg = await loadConfig();
  if (!cfg.jiraBaseUrl) {
    throw new Error("jiraBaseUrl is not configured in plugin Settings.");
  }
  const issueKey = normalizeIssueKey(args && args.issueKey);
  const targetName = String((args && args.transitionName) || "").trim();
  if (!issueKey) throw new Error("issueKey is required.");
  if (!targetName) throw new Error("transitionName is required.");

  const apiBase = cfg.deploymentMode === "cloud" ? "/rest/api/3" : "/rest/api/2";
  const transUrl =
    cfg.jiraBaseUrl + apiBase + "/issue/" + encodeURIComponent(issueKey) + "/transitions";

  const listRes = await atlassianRequest(cfg, "GET", transUrl);
  if (!listRes || !listRes.ok) {
    throw new Error(formatHttpError(listRes, "Failed to load transitions for " + issueKey));
  }
  const transitions =
    listRes.json && Array.isArray(listRes.json.transitions) ? listRes.json.transitions : [];
  const targetLower = targetName.toLowerCase();
  let matched = transitions.find(
    (tr) => String(tr.name || "").trim().toLowerCase() === targetLower,
  );
  if (!matched) {
    matched = transitions.find(
      (tr) =>
        tr.to &&
        typeof tr.to.name === "string" &&
        tr.to.name.trim().toLowerCase() === targetLower,
    );
  }
  if (!matched) {
    const available = transitions.map((tr) => String(tr.name || "")).filter(Boolean);
    throw new Error(
      'Transition "' +
        targetName +
        '" not found for ' +
        issueKey +
        ". Available transitions: " +
        (available.length > 0 ? available.join(", ") : "(none)"),
    );
  }

  const postRes = await atlassianRequest(cfg, "POST", transUrl, {
    transition: { id: String(matched.id) },
  });
  if (!postRes || !postRes.ok) {
    throw new Error(formatHttpError(postRes, "Failed to apply transition on " + issueKey));
  }
  cacheClear();
  return {
    ok: true,
    issueKey,
    transitionId: String(matched.id),
    transitionName: String(matched.name || targetName),
    toStatus: matched.to && matched.to.name ? String(matched.to.name) : String(matched.name || targetName),
  };
}

async function addJiraComment(args) {
  const cfg = await loadConfig();
  if (!cfg.jiraBaseUrl) {
    throw new Error("jiraBaseUrl is not configured in plugin Settings.");
  }
  const issueKey = normalizeIssueKey(args && args.issueKey);
  const bodyText = String((args && args.body) || "").trim();
  if (!issueKey) throw new Error("issueKey is required.");
  if (!bodyText) throw new Error("body is required.");

  const apiBase = cfg.deploymentMode === "cloud" ? "/rest/api/3" : "/rest/api/2";
  const url = cfg.jiraBaseUrl + apiBase + "/issue/" + encodeURIComponent(issueKey) + "/comment";
  const payload =
    cfg.deploymentMode === "cloud" ? { body: textToAdf(bodyText) } : { body: bodyText };

  const res = await atlassianRequest(cfg, "POST", url, payload);
  if (!res || !res.ok) {
    throw new Error(formatHttpError(res, "Failed to post comment on " + issueKey));
  }
  cacheClear();
  const data = res.json || {};
  return {
    ok: true,
    issueKey,
    commentId: String(data.id || ""),
    deploymentMode: cfg.deploymentMode,
    created: String(data.created || ""),
  };
}

async function searchConfluencePages(args) {
  const cfg = await loadConfig();
  if (!cfg.confluenceBaseUrl) {
    throw new Error("confluenceBaseUrl (or jiraBaseUrl) is not configured in plugin Settings.");
  }
  const query = String((args && args.query) || "").trim();
  const spaceKey = String((args && args.spaceKey) || cfg.defaultConfluenceSpace || "").trim();
  const limit = Math.min(30, Math.max(1, Number(args && args.limit) || 12));

  const clauses = ["type = page"];
  if (spaceKey) {
    clauses.push('space = "' + escapeCqlLiteral(spaceKey) + '"');
  }
  if (query) {
    clauses.push('text ~ "' + escapeCqlLiteral(query) + '"');
  }
  const cql = clauses.join(" AND ") + " ORDER BY lastmodified DESC";

  const cacheKey = "conf:search:" + cfg.confluenceBaseUrl + ":" + cql + ":" + limit;
  const cached = cacheGet(cacheKey);
  if (cached) return { ...cached, cached: true };

  const url =
    cfg.confluenceBaseUrl +
    "/rest/api/content/search?cql=" +
    encodeURIComponent(cql) +
    "&limit=" +
    limit +
    "&expand=space,version,history.lastUpdated";

  const res = await atlassianRequest(cfg, "GET", url);
  if (!res || !res.ok) {
    throw new Error(formatHttpError(res, "Failed to search Confluence pages"));
  }
  const data = res.json || {};
  const rawResults = Array.isArray(data.results) ? data.results : [];
  const pages = rawResults.map((item) => {
    const webui = item && item._links && item._links.webui ? String(item._links.webui) : "";
    const pageUrl = webui
      ? webui.startsWith("http")
        ? webui
        : cfg.confluenceBaseUrl + (webui.startsWith("/") ? webui : "/" + webui)
      : cfg.confluenceBaseUrl;
    const when =
      (item && item.version && item.version.when) ||
      (item && item.history && item.history.lastUpdated && item.history.lastUpdated.when) ||
      "";
    return {
      id: String((item && item.id) || ""),
      title: String((item && item.title) || "Untitled"),
      spaceKey: String((item && item.space && item.space.key) || ""),
      spaceName: String((item && item.space && item.space.name) || ""),
      version: item && item.version && typeof item.version.number === "number" ? item.version.number : 1,
      updated: String(when).slice(0, 10),
      url: pageUrl,
    };
  });

  const output = {
    deploymentMode: cfg.deploymentMode,
    cql,
    count: pages.length,
    pages,
  };
  cacheSet(cacheKey, output);
  return output;
}

async function getConfluencePage(args) {
  const cfg = await loadConfig();
  if (!cfg.confluenceBaseUrl) {
    throw new Error("confluenceBaseUrl (or jiraBaseUrl) is not configured in plugin Settings.");
  }
  const pageId = String((args && args.pageId) || "").trim();
  if (!pageId) throw new Error("pageId is required.");

  const cacheKey = "conf:page:" + cfg.confluenceBaseUrl + ":" + pageId;
  const cached = cacheGet(cacheKey);
  if (cached) return { ...cached, cached: true };

  const url =
    cfg.confluenceBaseUrl +
    "/rest/api/content/" +
    encodeURIComponent(pageId) +
    "?expand=body.storage,space,version";

  const res = await atlassianRequest(cfg, "GET", url);
  if (!res || !res.ok) {
    throw new Error(formatHttpError(res, "Failed to fetch Confluence page " + pageId));
  }
  const data = res.json || {};
  const storageHtml =
    data.body && data.body.storage && typeof data.body.storage.value === "string"
      ? data.body.storage.value
      : "";
  const webui = data._links && data._links.webui ? String(data._links.webui) : "";
  const pageUrl = webui
    ? webui.startsWith("http")
      ? webui
      : cfg.confluenceBaseUrl + (webui.startsWith("/") ? webui : "/" + webui)
    : cfg.confluenceBaseUrl;

  const result = {
    deploymentMode: cfg.deploymentMode,
    id: String(data.id || pageId),
    title: String(data.title || "Untitled"),
    spaceKey: String((data.space && data.space.key) || ""),
    spaceName: String((data.space && data.space.name) || ""),
    version: data.version && typeof data.version.number === "number" ? data.version.number : 1,
    updated: String((data.version && data.version.when) || "").slice(0, 10),
    url: pageUrl,
    markdown: confluenceStorageToMarkdown(storageHtml),
  };
  cacheSet(cacheKey, result);
  return result;
}

// ---------------------------------------------------------------------------
// Tool Invocation Audit Log & Host Event Subscriptions
// ---------------------------------------------------------------------------

async function recordToolLog(toolName, status, summary) {
  try {
    const existing = await vibex.storage.get(KV_TOOL_LOG_KEY);
    const list = Array.isArray(existing) ? existing : [];
    const next = [
      {
        id: Date.now() + "-" + Math.random().toString(36).slice(2, 6),
        toolName,
        status,
        summary: String(summary || "").slice(0, 160),
        at: new Date().toISOString().slice(11, 19),
      },
      ...list,
    ].slice(0, 20);
    await vibex.storage.set(KV_TOOL_LOG_KEY, next);
  } catch {
    // Non-fatal storage update
  }
}

host.on("settings.changed", () => {
  cacheClear();
});

host.on("agent.tool.invoke", async (req) => {
  const callId = req && req.callId;
  const toolName = req && req.toolName;
  const args = (req && req.arguments) || {};
  if (!callId || !toolName) return;

  try {
    let result;
    if (toolName === "search_jira_issues") {
      result = await searchJiraIssues(args);
      await recordToolLog(toolName, "ok", "Found " + result.count + " issues");
    } else if (toolName === "get_jira_issue") {
      result = await getJiraIssue(args);
      await recordToolLog(toolName, "ok", result.key + " · " + result.status);
    } else if (toolName === "transition_jira_issue") {
      result = await transitionJiraIssue(args);
      await recordToolLog(toolName, "ok", result.issueKey + " -> " + result.toStatus);
    } else if (toolName === "add_jira_comment") {
      result = await addJiraComment(args);
      await recordToolLog(toolName, "ok", "Commented on " + result.issueKey);
    } else if (toolName === "search_confluence_pages") {
      result = await searchConfluencePages(args);
      await recordToolLog(toolName, "ok", "Found " + result.count + " pages");
    } else if (toolName === "get_confluence_page") {
      result = await getConfluencePage(args);
      await recordToolLog(toolName, "ok", result.title);
    } else {
      throw new Error("Unsupported Jira/Confluence tool: " + toolName);
    }
    await vibex.agent.respondTool({ callId, ok: true, result });
  } catch (err) {
    const message = err && err.message ? String(err.message) : String(err);
    await recordToolLog(toolName, "error", message);
    try {
      await vibex.agent.respondTool({ callId, ok: false, error: message });
    } catch {
      // Ignore if host request timed out
    }
  }
});

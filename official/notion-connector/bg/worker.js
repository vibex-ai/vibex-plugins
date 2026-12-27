import { host, vibex } from "@vibex-ai/api";

// Official Vibex Notion Connector v0.2.0 — Headless Warm-Pool Worker
// Executes Notion Agent Tools inside Vibex's pooled QuickJS worker on both
// Desktop and headless `vibex-server`, using host-expanded `${secret:notionToken}`
// and `${oauth:access_token}` HTTP proxy headers plus a 60s in-memory page/block cache.

const NOTION_VERSION = "2022-06-28";
const PAGE_CACHE_TTL_MS = 60 * 1000;
const KV_TOOL_LOG_KEY = "notion:tool_log:v1";

// Warm-pool TTL cache for Notion page metadata + Markdown blocks (60s TTL).
const pageBlockCache = new Map(); // "<pageId>:<maxBlocks>" -> { expiresAt, data }

let cachedDefaultParentPageId = "";

// ---------------------------------------------------------------------------
// Auth, Settings & Host-Proxied Notion API
// ---------------------------------------------------------------------------

function normalizeNotionId(raw) {
  return String(raw || "").trim().replace(/[^a-fA-F0-9-]/g, "");
}

async function loadSettings() {
  try {
    const res = await vibex.app.settings();
    const values = (res && res.values) || {};
    cachedDefaultParentPageId =
      typeof values.defaultParentPageId === "string"
        ? values.defaultParentPageId.trim()
        : "";
  } catch {
    // Keep existing value
  }
  return { defaultParentPageId: cachedDefaultParentPageId };
}

async function resolveAuthMode() {
  const [secRes, oauthRes] = await Promise.allSettled([
    vibex.secrets.has("notionToken"),
    vibex.auth.status(),
  ]);
  const oauthConnected = Boolean(
    oauthRes.status === "fulfilled" && oauthRes.value && oauthRes.value.connected,
  );
  const hasTokenSecret = Boolean(
    secRes.status === "fulfilled" &&
      secRes.value &&
      (secRes.value.configured || secRes.value.has),
  );
  if (!oauthConnected && !hasTokenSecret) {
    throw new Error(
      "Notion credentials are not configured. Set `notionToken` in Config Center -> Plugins -> Notion Connector -> Settings or connect Notion OAuth first.",
    );
  }
  return { oauthConnected, hasTokenSecret };
}

async function notionApi(method, apiPath, body) {
  const { oauthConnected } = await resolveAuthMode();
  const req = {
    method,
    url: "https://api.notion.com/v1" + apiPath,
    headers: {
      Authorization: oauthConnected
        ? "Bearer ${oauth:access_token}"
        : "Bearer ${secret:notionToken}",
      "Notion-Version": NOTION_VERSION,
      "Content-Type": "application/json",
    },
  };
  if (body !== undefined && body !== null) {
    req.body = body;
  }
  const res = await vibex.http.request(req);
  if (!res || !res.ok) {
    const msg =
      (res && res.json && res.json.message) ||
      (res && res.body ? String(res.body).slice(0, 200) : "HTTP " + (res ? res.status : "error"));
    throw new Error(msg);
  }
  return res.json || {};
}

// ---------------------------------------------------------------------------
// Notion Block <-> Markdown Helpers
// ---------------------------------------------------------------------------

function plainTextFromRichText(arr) {
  if (!Array.isArray(arr)) return "";
  return arr.map((item) => (item && item.plain_text ? String(item.plain_text) : "")).join("");
}

function extractPageTitle(item) {
  if (!item || typeof item !== "object") return "Untitled";
  if (item.object === "database" && Array.isArray(item.title)) {
    const title = plainTextFromRichText(item.title).trim();
    return title || "Untitled Database";
  }
  const props = item.properties || {};
  for (const prop of Object.values(props)) {
    if (prop && prop.type === "title" && Array.isArray(prop.title)) {
      const title = plainTextFromRichText(prop.title).trim();
      if (title) return title;
    }
  }
  return "Untitled Page";
}

function extractPageIcon(item) {
  if (!item || !item.icon) return item && item.object === "database" ? "▤" : "📄";
  if (item.icon.type === "emoji" && item.icon.emoji) return item.icon.emoji;
  return item.object === "database" ? "▤" : "📄";
}

function summarizeNotionObject(item) {
  return {
    id: String(item.id || ""),
    object: item.object === "database" ? "database" : "page",
    title: extractPageTitle(item),
    icon: extractPageIcon(item),
    url: String(item.url || ""),
    lastEdited: String(item.last_edited_time || "").slice(0, 10),
  };
}

function blocksToMarkdown(blocks) {
  if (!Array.isArray(blocks) || blocks.length === 0) return "";
  const lines = [];
  for (const b of blocks) {
    if (!b || !b.type) continue;
    const data = b[b.type] || {};
    const txt = plainTextFromRichText(data.rich_text);
    switch (b.type) {
      case "heading_1":
        lines.push("# " + txt);
        break;
      case "heading_2":
        lines.push("## " + txt);
        break;
      case "heading_3":
        lines.push("### " + txt);
        break;
      case "bulleted_list_item":
        lines.push("- " + txt);
        break;
      case "numbered_list_item":
        lines.push("1. " + txt);
        break;
      case "to_do":
        lines.push((data.checked ? "- [x] " : "- [ ] ") + txt);
        break;
      case "quote":
      case "callout":
        lines.push("> " + txt);
        break;
      case "code":
        lines.push("```" + (data.language || "") + "\n" + txt + "\n```");
        break;
      case "divider":
        lines.push("---");
        break;
      default:
        if (txt.trim()) lines.push(txt);
        break;
    }
  }
  return lines.join("\n\n");
}

function richText(content) {
  return [{ type: "text", text: { content: String(content || "").slice(0, 1900) } }];
}

function markdownToNotionBlocks(markdown) {
  const lines = String(markdown || "").split("\r\n").join("\n").split("\n");
  const blocks = [];
  let inCode = false;
  let codeLang = "plain text";
  let codeLines = [];

  for (const rawLine of lines) {
    if (blocks.length >= 80) break;
    if (rawLine.trim().startsWith("```")) {
      if (!inCode) {
        inCode = true;
        codeLang = rawLine.trim().slice(3).trim() || "plain text";
        codeLines = [];
      } else {
        inCode = false;
        blocks.push({
          object: "block",
          type: "code",
          code: {
            rich_text: richText(codeLines.join("\n")),
            language: codeLang,
          },
        });
      }
      continue;
    }
    if (inCode) {
      codeLines.push(rawLine);
      continue;
    }
    const line = rawLine.trim();
    if (!line) continue;
    if (line === "---" || line === "***") {
      blocks.push({ object: "block", type: "divider", divider: {} });
    } else if (line.startsWith("### ")) {
      blocks.push({ object: "block", type: "heading_3", heading_3: { rich_text: richText(line.slice(4)) } });
    } else if (line.startsWith("## ")) {
      blocks.push({ object: "block", type: "heading_2", heading_2: { rich_text: richText(line.slice(3)) } });
    } else if (line.startsWith("# ")) {
      blocks.push({ object: "block", type: "heading_1", heading_1: { rich_text: richText(line.slice(2)) } });
    } else if (line.startsWith("- [x] ") || line.startsWith("- [X] ")) {
      blocks.push({ object: "block", type: "to_do", to_do: { rich_text: richText(line.slice(6)), checked: true } });
    } else if (line.startsWith("- [ ] ")) {
      blocks.push({ object: "block", type: "to_do", to_do: { rich_text: richText(line.slice(6)), checked: false } });
    } else if (line.startsWith("- ") || line.startsWith("* ")) {
      blocks.push({ object: "block", type: "bulleted_list_item", bulleted_list_item: { rich_text: richText(line.slice(2)) } });
    } else if (/^\d+\.\s+/.test(line)) {
      blocks.push({
        object: "block",
        type: "numbered_list_item",
        numbered_list_item: { rich_text: richText(line.replace(/^\d+\.\s+/, "")) },
      });
    } else if (line.startsWith("> ")) {
      blocks.push({ object: "block", type: "quote", quote: { rich_text: richText(line.slice(2)) } });
    } else {
      blocks.push({ object: "block", type: "paragraph", paragraph: { rich_text: richText(line) } });
    }
  }
  return blocks;
}

// ---------------------------------------------------------------------------
// Core Notion Operations (Warm-Pool Cached)
// ---------------------------------------------------------------------------

function invalidatePageCache(pageId) {
  const prefix = pageId + ":";
  for (const key of pageBlockCache.keys()) {
    if (key.startsWith(prefix)) {
      pageBlockCache.delete(key);
    }
  }
}

async function searchPages({ query = "", filter = "all", pageSize = 10 } = {}) {
  const body = {
    page_size: Math.min(20, Math.max(1, Number(pageSize) || 10)),
    sort: { direction: "descending", timestamp: "last_edited_time" },
  };
  if (query && String(query).trim()) {
    body.query = String(query).trim();
  }
  if (filter === "page" || filter === "database") {
    body.filter = { property: "object", value: filter };
  }
  const data = await notionApi("POST", "/search", body);
  const items = (Array.isArray(data.results) ? data.results : []).map(summarizeNotionObject);
  return { count: items.length, results: items };
}

async function getPage({ pageId, maxBlocks = 60 } = {}) {
  const cleanId = normalizeNotionId(pageId);
  if (!cleanId) throw new Error("pageId is required");
  const limit = Math.min(100, Math.max(1, Number(maxBlocks) || 60));
  const cacheKey = cleanId + ":" + limit;
  const now = Date.now();

  const cached = pageBlockCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return { ...cached.data, cached: true };
  }

  const [pageJson, blocksJson] = await Promise.all([
    notionApi("GET", "/pages/" + cleanId),
    notionApi("GET", "/blocks/" + cleanId + "/children?page_size=" + limit),
  ]);
  const summary = summarizeNotionObject(pageJson);
  const blocks = Array.isArray(blocksJson.results) ? blocksJson.results : [];
  const markdown = blocksToMarkdown(blocks);
  const result = {
    id: summary.id,
    title: summary.title,
    url: summary.url,
    lastEdited: summary.lastEdited,
    blockCount: blocks.length,
    markdown,
    cached: false,
  };
  pageBlockCache.set(cacheKey, { expiresAt: now + PAGE_CACHE_TTL_MS, data: result });
  return result;
}

async function createPage({ parentPageId, title, markdown = "" } = {}) {
  const settings = await loadSettings();
  const targetParent = normalizeNotionId(parentPageId || settings.defaultParentPageId);
  if (!targetParent) {
    throw new Error(
      "parentPageId is required (pass parentPageId or configure defaultParentPageId in Settings)",
    );
  }
  const cleanTitle = String(title || "").trim();
  if (!cleanTitle) throw new Error("title is required");

  const payload = {
    parent: { page_id: targetParent },
    properties: {
      title: {
        title: richText(cleanTitle),
      },
    },
  };
  const children = markdownToNotionBlocks(markdown);
  if (children.length > 0) {
    payload.children = children;
  }
  const created = await notionApi("POST", "/pages", payload);
  return summarizeNotionObject(created);
}

async function appendBlocks({ pageId, markdown } = {}) {
  const cleanId = normalizeNotionId(pageId);
  if (!cleanId) throw new Error("pageId is required");
  const children = markdownToNotionBlocks(markdown);
  if (children.length === 0) throw new Error("markdown content is empty");
  const res = await notionApi("PATCH", "/blocks/" + cleanId + "/children", { children });
  invalidatePageCache(cleanId);
  return {
    pageId: cleanId,
    appendedBlocks: Array.isArray(res.results) ? res.results.length : children.length,
  };
}

// ---------------------------------------------------------------------------
// Telemetry & Host Event Subscriptions
// ---------------------------------------------------------------------------

async function recordToolInvocation(toolName, status, summary) {
  try {
    const existing = await vibex.storage.get(KV_TOOL_LOG_KEY);
    const list = Array.isArray(existing) ? existing : [];
    const next = [
      {
        id: Date.now() + "-" + Math.random().toString(36).slice(2, 6),
        source: "bg-worker",
        toolName,
        status,
        summary: String(summary || "").slice(0, 140),
        at: new Date().toISOString().slice(11, 19),
      },
      ...list,
    ].slice(0, 16);
    await vibex.storage.set(KV_TOOL_LOG_KEY, next);
  } catch {
    // Non-fatal
  }
}

host.on("agent.tool.invoke", async (payload) => {
  const callId = payload && payload.callId;
  const toolName = payload && payload.toolName;
  const args = (payload && payload.arguments) || {};
  if (!callId || !toolName) return;

  try {
    let result;
    if (toolName === "search_pages") {
      result = await searchPages(args);
      await recordToolInvocation(toolName, "ok", "Found " + result.count + " pages");
    } else if (toolName === "get_page") {
      result = await getPage(args);
      await recordToolInvocation(
        toolName,
        "ok",
        result.title + (result.cached ? " (cached)" : ""),
      );
    } else if (toolName === "create_page") {
      result = await createPage(args);
      await recordToolInvocation(toolName, "ok", "Created: " + result.title);
    } else if (toolName === "append_blocks") {
      result = await appendBlocks(args);
      await recordToolInvocation(toolName, "ok", "Appended " + result.appendedBlocks + " blocks");
    } else {
      throw new Error("Unsupported Notion tool: " + toolName);
    }
    await vibex.agent.respondTool({ callId, ok: true, result });
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    await recordToolInvocation(toolName, "error", message);
    try {
      await vibex.agent.respondTool({ callId, ok: false, error: message });
    } catch {
      // Ignore if host timed out
    }
  }
});

host.on("settings.changed", () => {
  pageBlockCache.clear();
  loadSettings().catch(() => {});
});

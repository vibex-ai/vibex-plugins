import { host, vibex } from "@vibex-ai/api";
import {
  mount,
  signal,
  computed,
  View,
  Text,
  Scroll,
  Button,
  Input,
  TextView,
} from "@vibex-ai/ui";
import { cond, each } from "nsh:rt";

// Official Vibex PostgreSQL Studio Connector v0.1.0 — Native GPUI Workbench
// Showcases persistent stdio MCP subprocess pooling (`postgres-mcp`),
// OS Keychain `${secret:databaseUrl}` injection, strict read-only SQL safety,
// warm schema caching, and EN / zh-CN live localization.

const MCP_SERVER_ID = "postgres-mcp";
const MCP_QUERY_TOOL = "query";
const CACHE_TTL_MS = 60 * 1000;
const KV_TOOL_LOG_KEY = "pg:tool_log:v1";
const KV_LAST_SQL_KEY = "pg:last_sql:v1";

// ---------------------------------------------------------------------------
// Bilingual Localization Table (en, zh-CN)
// ---------------------------------------------------------------------------

const STRINGS = {
  en: {
    appTitle: "PostgreSQL Studio",
    statusReady: "Keychain · MCP Ready",
    statusSetup: "Setup Required",
    tabTables: "Tables",
    tabSql: "Read-Only SQL",
    tabMcp: "MCP & Tools",
    refreshBtn: "Refresh",
    schemaLabel: "Schema",
    filterPlaceholder: "Filter tables & views…",
    loadTablesBtn: "Load",
    setupTitle: "Connect Your PostgreSQL Database",
    setupBody:
      "Your connection URI is stored strictly in your OS Keychain and injected into the pooled stdio `@modelcontextprotocol/server-postgres` subprocess via `${secret:databaseUrl}`. Plaintext credentials never enter the plugin JS sandbox.",
    setupStep1:
      "1. Open Config Center → Plugins → PostgreSQL Studio Connector → Settings.",
    setupStep2:
      "2. Paste a read-only URI into PostgreSQL Connection URI (e.g. postgresql://readonly_user:pass@localhost:5432/mydb) and click Save.",
    recheckBtn: "Check Connection",
    emptyTables: "No tables found in this schema. Check the schema name or click Load.",
    columnsHeading: "Columns",
    constraintsHeading: "Constraints",
    indexesHeading: "Indexes",
    sendSchemaBtn: "Send Schema to Agent",
    previewRowsBtn: "Preview Rows",
    guardBadgeStrict: "Read-Only Guard ON · Auto LIMIT {n}",
    guardBadgeRelaxed: "Read-Only SQL · Auto LIMIT {n}",
    sqlPlaceholder: "SELECT table_name, table_type FROM information_schema.tables WHERE table_schema = 'public';",
    runSqlBtn: "Run Query",
    explainBtn: "EXPLAIN JSON",
    sendResultBtn: "Send Result to Agent",
    sampleTables: "Tables",
    sampleSizes: "Table Sizes",
    sampleActivity: "Connections",
    resultMeta: "{rows} rows · {ms} ms",
    resultTruncated: " (capped at {n})",
    emptyResult: "Run a read-only SELECT, WITH, SHOW, or EXPLAIN query to preview results here.",
    mcpHeading: "Persistent stdio MCP Subprocess Pool",
    mcpSub:
      "Vibex manages `@modelcontextprotocol/server-postgres` in a hardened host session pool (idle TTL reuse + crash backoff) and routes `vibex.mcp.callOwnTool` without requiring plugin network permissions.",
    clearCacheBtn: "Clear Schema Cache",
    toolsHeading: "Guarded Agent Tools (Warm QuickJS Worker)",
    recentCallsHeading: "Recent Tool Invocations",
    noCallsYet: "Ask any Agent to inspect tables or explain a query to see live tool calls here.",
    toastSentSchema: "Sent table schema to active Agent session",
    toastSentResult: "Sent SQL query result to active Agent session",
    toastRefreshed: "PostgreSQL schema refreshed",
    toastCacheCleared: "Warm schema cache cleared",
    toastMissingUrl:
      "Configure databaseUrl in Config Center → Plugins → PostgreSQL Studio Connector → Settings first.",
    errorPrefix: "PostgreSQL error",
    rowsApprox: "~{n} rows",
    nullableYes: "NULL",
    nullableNo: "NOT NULL",
    cacheInfo: "Warm cache: {t} schemas · {d} tables",
  },
  "zh-CN": {
    appTitle: "PostgreSQL 工作室",
    statusReady: "密钥链 · MCP 就绪",
    statusSetup: "待配置连接串",
    tabTables: "表结构",
    tabSql: "只读 SQL",
    tabMcp: "MCP 与工具",
    refreshBtn: "刷新",
    schemaLabel: "Schema",
    filterPlaceholder: "按表名过滤表与视图…",
    loadTablesBtn: "加载",
    setupTitle: "连接你的 PostgreSQL 数据库",
    setupBody:
      "连接 URI 仅保存在系统密钥链中，并由 Rust 宿主通过 `${secret:databaseUrl}` 注入到持久化的 stdio `@modelcontextprotocol/server-postgres` 子进程池，明文密码绝不进入插件沙箱。",
    setupStep1: "1. 打开 配置中心 → 插件 → PostgreSQL 数据库工作室 → 配置。",
    setupStep2:
      "2. 在 PostgreSQL 连接字符串（URI）中填入只读账号 URI（如 postgresql://readonly_user:pass@localhost:5432/mydb）并保存。",
    recheckBtn: "重新检测连接",
    emptyTables: "当前 Schema 下未查到表，请确认 Schema 名称后点击加载。",
    columnsHeading: "字段列表",
    constraintsHeading: "主键与约束",
    indexesHeading: "索引定义",
    sendSchemaBtn: "发送表结构给 Agent",
    previewRowsBtn: "预览前几行",
    guardBadgeStrict: "严格只读守卫开启 · 自动 LIMIT {n}",
    guardBadgeRelaxed: "只读模式 · 自动 LIMIT {n}",
    sqlPlaceholder: "SELECT table_name, table_type FROM information_schema.tables WHERE table_schema = 'public';",
    runSqlBtn: "执行只读查询",
    explainBtn: "EXPLAIN 计划",
    sendResultBtn: "发送结果给 Agent",
    sampleTables: "查看所有表",
    sampleSizes: "表体积排行",
    sampleActivity: "活跃连接",
    resultMeta: "{rows} 行 · {ms} ms",
    resultTruncated: "（已按上限 {n} 行截断）",
    emptyResult: "输入只读 SELECT / WITH / SHOW / EXPLAIN 语句并执行，结果将在此原生展示。",
    mcpHeading: "持久化 stdio MCP 子进程池",
    mcpSub:
      "Vibex 在宿主托管的 MCP 会话池中复用 `@modelcontextprotocol/server-postgres`（支持空闲回收与崩溃退避），插件通过 `vibex.mcp.callOwnTool` 调用，无需网络权限。",
    clearCacheBtn: "清空 Schema 缓存",
    toolsHeading: "受保护的 Agent 工具（QuickJS 热池 Worker）",
    recentCallsHeading: "近期工具调用记录",
    noCallsYet: "在会话中让 Agent 检查表结构或分析查询计划，调用日志会实时显示在这里。",
    toastSentSchema: "已将表结构 Markdown 发送到当前 Agent 会话",
    toastSentResult: "已将查询结果发送到当前 Agent 会话",
    toastRefreshed: "已刷新 PostgreSQL Schema",
    toastCacheCleared: "已清空热池 Schema 缓存",
    toastMissingUrl:
      "请先在 配置中心 → 插件 → PostgreSQL 数据库工作室 → 配置 中填写 databaseUrl。",
    errorPrefix: "PostgreSQL 错误",
    rowsApprox: "约 {n} 行",
    nullableYes: "可空",
    nullableNo: "非空",
    cacheInfo: "热池缓存：{t} 个 Schema · {d} 张表详情",
  },
};

function resolveLocaleKey(raw) {
  const s = String(raw || "en").trim().toLowerCase();
  if (s.startsWith("zh")) return "zh-CN";
  return "en";
}

// ---------------------------------------------------------------------------
// Strict Character-Level PostgreSQL Lexer & Read-Only Guard
// ---------------------------------------------------------------------------

const ALLOWED_LEADING_KEYWORDS = new Set([
  "SELECT",
  "WITH",
  "SHOW",
  "EXPLAIN",
  "VALUES",
  "TABLE",
]);

const FORBIDDEN_KEYWORDS = new Set([
  "DROP",
  "DELETE",
  "UPDATE",
  "INSERT",
  "ALTER",
  "TRUNCATE",
  "GRANT",
  "REVOKE",
  "CREATE",
  "MERGE",
  "COPY",
  "CALL",
  "DO",
  "LOCK",
  "VACUUM",
  "REINDEX",
  "CLUSTER",
  "SET",
  "RESET",
  "LISTEN",
  "NOTIFY",
  "UNLISTEN",
  "PREPARE",
  "EXECUTE",
  "DEALLOCATE",
  "DISCARD",
  "SECURITY",
  "COMMENT",
  "REFRESH",
  "CHECKPOINT",
  "IMPORT",
  "INTO",
]);

const FORBIDDEN_FUNCTIONS = new Set([
  "PG_TERMINATE_BACKEND",
  "PG_CANCEL_BACKEND",
  "PG_RELOAD_CONF",
  "PG_ROTATE_LOGFILE",
  "PG_READ_FILE",
  "PG_READ_BINARY_FILE",
  "PG_LS_DIR",
  "PG_STAT_FILE",
  "PG_WRITE_FILE",
  "LO_IMPORT",
  "LO_EXPORT",
  "DBLINK_EXEC",
  "DBLINK_CONNECT",
]);

function isIdentStart(ch) {
  const code = ch.charCodeAt(0);
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || ch === "_";
}

function isIdentPart(ch) {
  const code = ch.charCodeAt(0);
  return isIdentStart(ch) || (code >= 48 && code <= 57) || ch === "$";
}

function readDollarTag(sql, start) {
  if (sql[start] !== "$") return null;
  let j = start + 1;
  if (j < sql.length && sql[j] === "$") return "$$";
  if (j >= sql.length || !isIdentStart(sql[j])) return null;
  while (j < sql.length && isIdentPart(sql[j]) && sql[j] !== "$") j += 1;
  if (j < sql.length && sql[j] === "$") return sql.slice(start, j + 1);
  return null;
}

function tokenizeSql(rawSql) {
  const sql = String(rawSql || "");
  const tokens = [];
  let i = 0;
  let parenDepth = 0;

  while (i < sql.length) {
    const ch = sql[i];
    const next = i + 1 < sql.length ? sql[i + 1] : "";

    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === "\f") {
      i += 1;
      continue;
    }
    if (ch === "-" && next === "-") {
      i += 2;
      while (i < sql.length && sql[i] !== "\n") i += 1;
      continue;
    }
    if (ch === "/" && next === "*") {
      let depth = 1;
      i += 2;
      while (i < sql.length && depth > 0) {
        if (sql[i] === "/" && sql[i + 1] === "*") {
          depth += 1;
          i += 2;
        } else if (sql[i] === "*" && sql[i + 1] === "/") {
          depth -= 1;
          i += 2;
        } else {
          i += 1;
        }
      }
      if (depth !== 0) throw new Error("SQL guard rejected query: unterminated block comment");
      continue;
    }
    if ((ch === "E" || ch === "e") && next === "'") {
      const start = i;
      i += 2;
      let closed = false;
      while (i < sql.length) {
        if (sql[i] === "\\") {
          i += 2;
          continue;
        }
        if (sql[i] === "'") {
          if (sql[i + 1] === "'") {
            i += 2;
            continue;
          }
          i += 1;
          closed = true;
          break;
        }
        i += 1;
      }
      if (!closed) throw new Error("SQL guard rejected query: unterminated escape string");
      tokens.push({ type: "string", value: sql.slice(start, i), depth: parenDepth, start, end: i });
      continue;
    }
    if (ch === "'") {
      const start = i;
      i += 1;
      let closed = false;
      while (i < sql.length) {
        if (sql[i] === "'") {
          if (sql[i + 1] === "'") {
            i += 2;
            continue;
          }
          i += 1;
          closed = true;
          break;
        }
        i += 1;
      }
      if (!closed) throw new Error("SQL guard rejected query: unterminated string literal");
      tokens.push({ type: "string", value: sql.slice(start, i), depth: parenDepth, start, end: i });
      continue;
    }
    if (ch === "\"") {
      const start = i;
      i += 1;
      let closed = false;
      while (i < sql.length) {
        if (sql[i] === "\"") {
          if (sql[i + 1] === "\"") {
            i += 2;
            continue;
          }
          i += 1;
          closed = true;
          break;
        }
        i += 1;
      }
      if (!closed) throw new Error("SQL guard rejected query: unterminated quoted identifier");
      tokens.push({ type: "quoted_ident", value: sql.slice(start, i), depth: parenDepth, start, end: i });
      continue;
    }
    if (ch === "$") {
      const tag = readDollarTag(sql, i);
      if (tag) {
        const start = i;
        const closePos = sql.indexOf(tag, i + tag.length);
        if (closePos === -1) {
          throw new Error("SQL guard rejected query: unterminated dollar-quoted string");
        }
        i = closePos + tag.length;
        tokens.push({ type: "string", value: sql.slice(start, i), depth: parenDepth, start, end: i });
        continue;
      }
    }
    if (ch === ";") {
      tokens.push({ type: "semi", value: ";", depth: parenDepth, start: i, end: i + 1 });
      i += 1;
      continue;
    }
    if (ch === "(") {
      tokens.push({ type: "lparen", value: "(", depth: parenDepth, start: i, end: i + 1 });
      parenDepth += 1;
      i += 1;
      continue;
    }
    if (ch === ")") {
      parenDepth -= 1;
      if (parenDepth < 0) throw new Error("SQL guard rejected query: unmatched closing parenthesis");
      tokens.push({ type: "rparen", value: ")", depth: parenDepth, start: i, end: i + 1 });
      i += 1;
      continue;
    }
    if (isIdentStart(ch)) {
      const start = i;
      i += 1;
      while (i < sql.length && isIdentPart(sql[i])) i += 1;
      const raw = sql.slice(start, i);
      tokens.push({ type: "word", value: raw, upper: raw.toUpperCase(), depth: parenDepth, start, end: i });
      continue;
    }
    const start = i;
    i += 1;
    tokens.push({ type: "punct", value: ch, depth: parenDepth, start, end: i });
  }
  if (parenDepth !== 0) throw new Error("SQL guard rejected query: unbalanced parentheses");
  return tokens;
}

function guardReadOnlySql(rawSql, options = {}) {
  const { strictReadOnly = true, allowExplainAnalyze = false, autoLimit = null } = options;
  const trimmedInput = String(rawSql || "").trim();
  if (!trimmedInput) throw new Error("SQL query is empty");
  if (trimmedInput.length > 20000) throw new Error("SQL query exceeds 20,000 characters");

  const tokens = tokenizeSql(trimmedInput);
  if (tokens.length === 0) throw new Error("SQL query contains only comments or whitespace");

  let trailingSemiStart = -1;
  for (let idx = 0; idx < tokens.length; idx += 1) {
    if (tokens[idx].type === "semi") {
      if (idx !== tokens.length - 1) {
        throw new Error(
          "SQL guard rejected stacked multi-statement query (only a single read-only statement is permitted)",
        );
      }
      trailingSemiStart = tokens[idx].start;
    }
  }
  const cleanTokens = trailingSemiStart >= 0 ? tokens.slice(0, -1) : tokens;
  if (cleanTokens.length === 0) throw new Error("SQL query is empty");

  const first = cleanTokens[0];
  if (first.type !== "word" || !ALLOWED_LEADING_KEYWORDS.has(first.upper)) {
    throw new Error(
      "SQL guard rejected `" +
        first.value +
        "`. Only read-only SELECT, WITH, SHOW, EXPLAIN, VALUES, or TABLE queries are allowed.",
    );
  }

  for (let idx = 0; idx < cleanTokens.length; idx += 1) {
    const tok = cleanTokens[idx];
    if (tok.type !== "word") continue;
    if (FORBIDDEN_KEYWORDS.has(tok.upper)) {
      throw new Error("SQL guard rejected forbidden keyword `" + tok.upper + "` in read-only mode");
    }
    if (strictReadOnly && FORBIDDEN_FUNCTIONS.has(tok.upper)) {
      throw new Error("SQL guard rejected restricted function `" + tok.value + "`");
    }
    if (strictReadOnly && tok.upper === "FOR" && tok.depth === 0) {
      const nextTok = cleanTokens[idx + 1];
      if (
        nextTok &&
        nextTok.type === "word" &&
        (nextTok.upper === "UPDATE" ||
          nextTok.upper === "SHARE" ||
          nextTok.upper === "NO" ||
          nextTok.upper === "KEY")
      ) {
        throw new Error("SQL guard rejected locking clause `FOR " + nextTok.upper + "`");
      }
    }
  }

  let explainBodyStart = null;
  if (first.upper === "EXPLAIN") {
    let cursor = 1;
    if (cursor < cleanTokens.length && cleanTokens[cursor].type === "lparen") {
      let depth = 0;
      while (cursor < cleanTokens.length) {
        const tok = cleanTokens[cursor];
        if (tok.type === "lparen") depth += 1;
        else if (tok.type === "rparen") {
          depth -= 1;
          if (depth === 0) {
            cursor += 1;
            break;
          }
        } else if (
          tok.type === "word" &&
          (tok.upper === "ANALYZE" || tok.upper === "ANALYSE") &&
          !allowExplainAnalyze
        ) {
          throw new Error("SQL guard rejected `EXPLAIN ANALYZE` to prevent execution side effects");
        }
        cursor += 1;
      }
    } else {
      while (
        cursor < cleanTokens.length &&
        cleanTokens[cursor].type === "word" &&
        (cleanTokens[cursor].upper === "ANALYZE" ||
          cleanTokens[cursor].upper === "ANALYSE" ||
          cleanTokens[cursor].upper === "VERBOSE")
      ) {
        if (
          (cleanTokens[cursor].upper === "ANALYZE" || cleanTokens[cursor].upper === "ANALYSE") &&
          !allowExplainAnalyze
        ) {
          throw new Error("SQL guard rejected `EXPLAIN ANALYZE` to prevent execution side effects");
        }
        cursor += 1;
      }
    }
    if (cursor >= cleanTokens.length || cleanTokens[cursor].type !== "word") {
      throw new Error("SQL guard rejected incomplete EXPLAIN statement");
    }
    const innerLead = cleanTokens[cursor].upper;
    if (
      innerLead !== "SELECT" &&
      innerLead !== "WITH" &&
      innerLead !== "VALUES" &&
      innerLead !== "TABLE"
    ) {
      throw new Error("SQL guard rejected EXPLAIN target `" + cleanTokens[cursor].value + "`");
    }
    explainBodyStart = cleanTokens[cursor].start;
  }

  let normalizedSql =
    trailingSemiStart >= 0 ? trimmedInput.slice(0, trailingSemiStart).trim() : trimmedInput;
  let limitApplied = false;
  if (
    autoLimit &&
    Number(autoLimit) > 0 &&
    (first.upper === "SELECT" ||
      first.upper === "WITH" ||
      first.upper === "VALUES" ||
      first.upper === "TABLE")
  ) {
    const hasTopLevelLimit = cleanTokens.some(
      (tok) =>
        tok.type === "word" &&
        tok.depth === 0 &&
        (tok.upper === "LIMIT" || tok.upper === "FETCH"),
    );
    if (!hasTopLevelLimit) {
      normalizedSql = normalizedSql + "\nLIMIT " + Math.floor(Number(autoLimit));
      limitApplied = true;
    }
  }

  return {
    sql: normalizedSql,
    statementType: first.upper,
    limitApplied,
    explainInnerSql:
      explainBodyStart !== null ? normalizedSql.slice(explainBodyStart).trim() : normalizedSql,
  };
}

// ---------------------------------------------------------------------------
// Reactive State & Warm Cache
// ---------------------------------------------------------------------------

const tablesCache = new Map();
const describeCache = new Map();

const activeLocale = signal("en");
const isDarkTheme = signal(true);
const activeTab = signal("tables");
const workspaceName = signal("");

const hasDatabaseUrl = signal(false);
const defaultSchema = signal("public");
const maxRows = signal(100);
const strictReadOnly = signal(true);

const schemaInput = signal("public");
const tableFilter = signal("");
const tables = signal([]);
const selectedTableName = signal("");
const selectedTableDetail = signal(null);

const sqlDraft = signal(
  "SELECT table_name, table_type\nFROM information_schema.tables\nWHERE table_schema = 'public'\nORDER BY table_name;",
);
const queryResult = signal(null);
const queryMarkdown = signal("");

const mcpServers = signal([]);
const toolLog = signal([]);
const cacheStats = signal({ tables: 0, describes: 0 });
const isBusy = signal(false);
const statusError = signal("");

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
  return typeof ev === "string" ? ev : String(ev && ev.value != null ? ev.value : "");
}

function updateCacheStats() {
  cacheStats.set({ tables: tablesCache.size, describes: describeCache.size });
}

const filteredTables = computed(() => {
  const q = tableFilter().trim().toLowerCase();
  const list = tables();
  if (!q) return list;
  return list.filter((item) => String(item.name || "").toLowerCase().includes(q));
});

// ---------------------------------------------------------------------------
// MCP Query Bridge & Data Formatting
// ---------------------------------------------------------------------------

function quoteSqlLiteral(str) {
  return "'" + String(str || "").split("'").join("''") + "'";
}

function quotePgIdent(ident) {
  return "\"" + String(ident || "").split("\"").join("\"\"") + "\"";
}

function sanitizeIdentifierParam(raw, fallback, label) {
  const cleaned = String(raw == null ? "" : raw).trim() || fallback;
  if (!cleaned) throw new Error(label + " is required");
  if (cleaned.length > 128) throw new Error(label + " exceeds 128 characters");
  for (let i = 0; i < cleaned.length; i += 1) {
    const code = cleaned.charCodeAt(i);
    if (code < 32 || code === 127) throw new Error(label + " contains control characters");
  }
  return cleaned;
}

function parseMcpQueryResult(raw) {
  if (raw == null) return { rows: [], columns: [], rawText: "" };
  if (raw.isError) {
    const errText = Array.isArray(raw.content)
      ? raw.content
          .map((p) => (p && typeof p.text === "string" ? p.text : ""))
          .filter(Boolean)
          .join("\n")
      : String(raw.error || raw.message || "PostgreSQL MCP query failed");
    throw new Error(errText || "PostgreSQL MCP query failed");
  }
  let parsed = null;
  let rawText = "";
  if (Array.isArray(raw.content)) {
    rawText = raw.content
      .map((p) => (p && typeof p.text === "string" ? p.text : ""))
      .filter(Boolean)
      .join("\n")
      .trim();
    if (rawText) {
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = null;
      }
    }
  } else if (Array.isArray(raw)) {
    parsed = raw;
  } else if (Array.isArray(raw.rows)) {
    parsed = raw.rows;
  } else if (typeof raw === "object") {
    parsed = raw;
  }

  let rows = [];
  if (Array.isArray(parsed)) rows = parsed;
  else if (parsed && Array.isArray(parsed.rows)) rows = parsed.rows;
  else if (parsed && typeof parsed === "object") rows = [parsed];
  else if (rawText) rows = [{ result: rawText }];

  const colSet = new Set();
  for (const row of rows) {
    if (row && typeof row === "object" && !Array.isArray(row)) {
      for (const k of Object.keys(row)) colSet.add(k);
    }
  }
  return { rows, columns: Array.from(colSet), rawText };
}

async function execMcpSql(sql) {
  if (!hasDatabaseUrl()) {
    await refreshConnectionStatus();
    if (!hasDatabaseUrl()) {
      throw new Error(t("toastMissingUrl"));
    }
  }
  const raw = await vibex.mcp.callOwnTool({
    serverId: MCP_SERVER_ID,
    name: MCP_QUERY_TOOL,
    arguments: { sql },
  });
  return parseMcpQueryResult(raw);
}

function escapeMdCell(val) {
  if (val === null || val === undefined) return "_NULL_";
  const str = typeof val === "object" ? JSON.stringify(val) : String(val);
  return str.split("|").join("\\|").split("\r").join("").split("\n").join(" ").slice(0, 120);
}

function formatRowsAsMarkdown(columns, rows) {
  if (!Array.isArray(rows) || rows.length === 0) {
    return "_(0 rows returned)_";
  }
  const cols = columns.length > 0 ? columns : ["result"];
  const header = "| " + cols.map(escapeMdCell).join(" | ") + " |";
  const sep = "| " + cols.map(() => "---").join(" | ") + " |";
  const body = rows.slice(0, 60).map((row) => {
    const vals = cols.map((c) => escapeMdCell(row && typeof row === "object" ? row[c] : row));
    return "| " + vals.join(" | ") + " |";
  });
  return [header, sep, ...body].join("\n");
}

function formatSchemaMarkdown(detail) {
  if (!detail) return "";
  const lines = [
    "## PostgreSQL Table: `" + detail.schema + "." + detail.table + "`",
    "",
    "### Columns (" + detail.columnCount + ")",
    "| # | Column | Type | Nullable | Default |",
    "| --- | --- | --- | --- | --- |",
  ];
  for (const col of detail.columns || []) {
    lines.push(
      "| " +
        col.position +
        " | `" +
        col.name +
        "` | `" +
        col.dataType +
        "` | " +
        (col.nullable ? "YES" : "NO") +
        " | " +
        (col.defaultValue ? "`" + escapeMdCell(col.defaultValue) + "`" : "—") +
        " |",
    );
  }
  if (Array.isArray(detail.constraints) && detail.constraints.length > 0) {
    lines.push("", "### Constraints");
    for (const c of detail.constraints) {
      lines.push(
        "- **" +
          c.type +
          "** `" +
          c.name +
          "`" +
          (c.column ? " on `" + c.column + "`" : "") +
          (c.references ? " -> `" + c.references + "`" : ""),
      );
    }
  }
  if (Array.isArray(detail.indexes) && detail.indexes.length > 0) {
    lines.push("", "### Indexes");
    for (const idx of detail.indexes) {
      lines.push("- `" + idx.name + "`: `" + idx.definition + "`");
    }
  }
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Core Operations (Shared by UI AND Agent Tool Handler)
// ---------------------------------------------------------------------------

async function fetchTables(schemaName, bypassCache) {
  const schema = sanitizeIdentifierParam(schemaName, defaultSchema(), "schema");
  const now = Date.now();
  if (!bypassCache) {
    const hit = tablesCache.get(schema);
    if (hit && hit.expiresAt > now) {
      return { ...hit.data, cached: true };
    }
  }

  const sql =
    "SELECT t.table_schema, t.table_name, t.table_type, " +
    "COALESCE(s.n_live_tup, 0) AS estimated_rows, " +
    "pg_size_pretty(pg_total_relation_size(format('%I.%I', t.table_schema, t.table_name))) AS total_size " +
    "FROM information_schema.tables t " +
    "LEFT JOIN pg_stat_user_tables s " +
    "ON s.schemaname = t.table_schema AND s.relname = t.table_name " +
    "WHERE t.table_schema = " +
    quoteSqlLiteral(schema) +
    " ORDER BY t.table_type, t.table_name LIMIT 250";

  let parsed;
  try {
    parsed = await execMcpSql(sql);
  } catch {
    const fallbackSql =
      "SELECT table_schema, table_name, table_type " +
      "FROM information_schema.tables " +
      "WHERE table_schema = " +
      quoteSqlLiteral(schema) +
      " ORDER BY table_type, table_name LIMIT 250";
    parsed = await execMcpSql(fallbackSql);
  }

  const list = parsed.rows.map((r) => ({
    schema: String(r.table_schema || schema),
    name: String(r.table_name || ""),
    type: String(r.table_type || "BASE TABLE"),
    estimatedRows: r.estimated_rows != null ? Number(r.estimated_rows) : null,
    totalSize: r.total_size != null ? String(r.total_size) : null,
  }));

  const payload = { schema, count: list.length, tables: list, cached: false };
  tablesCache.set(schema, { expiresAt: now + CACHE_TTL_MS, data: payload });
  updateCacheStats();
  return payload;
}

async function fetchTableDetail(schemaName, tableName, bypassCache) {
  const schema = sanitizeIdentifierParam(schemaName, defaultSchema(), "schema");
  const table = sanitizeIdentifierParam(tableName, "", "table");
  const key = schema + "." + table;
  const now = Date.now();
  if (!bypassCache) {
    const hit = describeCache.get(key);
    if (hit && hit.expiresAt > now) {
      return { ...hit.data, cached: true };
    }
  }

  const schemaLit = quoteSqlLiteral(schema);
  const tableLit = quoteSqlLiteral(table);
  const columnsSql =
    "SELECT ordinal_position, column_name, data_type, udt_name, is_nullable, " +
    "column_default, character_maximum_length " +
    "FROM information_schema.columns " +
    "WHERE table_schema = " +
    schemaLit +
    " AND table_name = " +
    tableLit +
    " ORDER BY ordinal_position LIMIT 300";

  const constraintsSql =
    "SELECT tc.constraint_name, tc.constraint_type, kcu.column_name, " +
    "ccu.table_schema AS foreign_table_schema, ccu.table_name AS foreign_table_name, " +
    "ccu.column_name AS foreign_column_name " +
    "FROM information_schema.table_constraints tc " +
    "LEFT JOIN information_schema.key_column_usage kcu " +
    "ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema " +
    "LEFT JOIN information_schema.constraint_column_usage ccu " +
    "ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema " +
    "WHERE tc.table_schema = " +
    schemaLit +
    " AND tc.table_name = " +
    tableLit +
    " ORDER BY tc.constraint_type, tc.constraint_name LIMIT 200";

  const indexesSql =
    "SELECT indexname AS index_name, indexdef AS index_def " +
    "FROM pg_indexes " +
    "WHERE schemaname = " +
    schemaLit +
    " AND tablename = " +
    tableLit +
    " ORDER BY indexname LIMIT 100";

  const [colsRes, consRes, idxRes] = await Promise.all([
    execMcpSql(columnsSql),
    execMcpSql(constraintsSql).catch(() => ({ rows: [] })),
    execMcpSql(indexesSql).catch(() => ({ rows: [] })),
  ]);

  const payload = {
    schema,
    table,
    columnCount: colsRes.rows.length,
    columns: colsRes.rows.map((c) => ({
      position: Number(c.ordinal_position || 0),
      name: String(c.column_name || ""),
      dataType: String(c.data_type || ""),
      udtName: String(c.udt_name || ""),
      nullable: String(c.is_nullable || "YES").toUpperCase() === "YES",
      defaultValue: c.column_default != null ? String(c.column_default) : null,
      maxLength: c.character_maximum_length != null ? Number(c.character_maximum_length) : null,
    })),
    constraints: consRes.rows.map((c) => ({
      name: String(c.constraint_name || ""),
      type: String(c.constraint_type || ""),
      column: c.column_name != null ? String(c.column_name) : null,
      references:
        c.constraint_type === "FOREIGN KEY" && c.foreign_table_name
          ? String(c.foreign_table_schema || schema) +
            "." +
            String(c.foreign_table_name) +
            "(" +
            String(c.foreign_column_name || "") +
            ")"
          : null,
    })),
    indexes: idxRes.rows.map((idx) => ({
      name: String(idx.index_name || ""),
      definition: String(idx.index_def || ""),
    })),
    cached: false,
  };
  describeCache.set(key, { expiresAt: now + CACHE_TTL_MS, data: payload });
  updateCacheStats();
  return payload;
}

async function executeReadonlyQuery(sql, requestedLimit) {
  const limitNum = Number(requestedLimit);
  const effectiveLimit =
    Number.isFinite(limitNum) && limitNum >= 1
      ? Math.min(maxRows(), Math.floor(limitNum))
      : maxRows();

  const guarded = guardReadOnlySql(sql, {
    strictReadOnly: strictReadOnly(),
    allowExplainAnalyze: false,
    autoLimit: effectiveLimit,
  });

  const startedAt = Date.now();
  const parsed = await execMcpSql(guarded.sql);
  const elapsedMs = Date.now() - startedAt;
  const truncated = parsed.rows.length > effectiveLimit;
  const rows = truncated ? parsed.rows.slice(0, effectiveLimit) : parsed.rows;

  return {
    statementType: guarded.statementType,
    executedSql: guarded.sql,
    limitApplied: guarded.limitApplied,
    effectiveLimit,
    columns: parsed.columns,
    rowCount: rows.length,
    truncated,
    elapsedMs,
    rows,
  };
}

async function executeExplainQuery(sql) {
  const guarded = guardReadOnlySql(sql, {
    strictReadOnly: strictReadOnly(),
    allowExplainAnalyze: false,
    autoLimit: null,
  });
  const explainSql = "EXPLAIN (FORMAT JSON) " + guarded.explainInnerSql;
  const startedAt = Date.now();
  const parsed = await execMcpSql(explainSql);
  const elapsedMs = Date.now() - startedAt;

  let plan = parsed.rows;
  if (parsed.rows.length === 1 && parsed.rows[0] && parsed.rows[0]["QUERY PLAN"] != null) {
    const rawPlan = parsed.rows[0]["QUERY PLAN"];
    if (typeof rawPlan === "string") {
      try {
        plan = JSON.parse(rawPlan);
      } catch {
        plan = rawPlan;
      }
    } else {
      plan = rawPlan;
    }
  }
  return {
    executedSql: explainSql,
    analyzeExecuted: false,
    elapsedMs,
    plan,
  };
}

// ---------------------------------------------------------------------------
// Agent Tool Handler (Fallback when Desktop UI Rail is Active)
// ---------------------------------------------------------------------------

async function recordToolInvocation(toolName, status, summary) {
  const next = [
    {
      id: Date.now() + "-" + Math.random().toString(36).slice(2, 6),
      source: "ui-rail",
      toolName,
      status,
      summary: String(summary || "").slice(0, 160),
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

async function handleAgentToolInvoke(payload) {
  const callId = payload && payload.callId;
  const toolName = payload && payload.toolName;
  const args = (payload && payload.arguments) || {};
  if (!callId || !toolName) return;

  try {
    await loadSettings();
    await refreshConnectionStatus();
    let result;
    if (toolName === "list_tables") {
      result = await fetchTables(args.schema, Boolean(args.refresh));
      await recordToolInvocation(toolName, "ok", result.schema + ": " + result.count + " tables");
    } else if (toolName === "describe_table") {
      result = await fetchTableDetail(args.schema, args.table, Boolean(args.refresh));
      await recordToolInvocation(
        toolName,
        "ok",
        result.schema + "." + result.table + " (" + result.columnCount + " cols)",
      );
    } else if (toolName === "run_readonly_query") {
      result = await executeReadonlyQuery(args.sql, args.limit);
      await recordToolInvocation(
        toolName,
        "ok",
        result.rowCount + " rows in " + result.elapsedMs + "ms",
      );
    } else if (toolName === "explain_query") {
      result = await executeExplainQuery(args.sql);
      await recordToolInvocation(toolName, "ok", "EXPLAIN JSON in " + result.elapsedMs + "ms");
    } else {
      throw new Error("Unsupported PostgreSQL Studio tool: " + toolName);
    }
    await vibex.agent.respondTool({ callId, ok: true, result });
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    await recordToolInvocation(toolName, "error", message);
    try {
      await vibex.agent.respondTool({ callId, ok: false, error: message });
    } catch {
      // Ignore timeout
    }
  }
}

// ---------------------------------------------------------------------------
// Host Sync & Interactive UI Actions
// ---------------------------------------------------------------------------

async function loadSettings() {
  try {
    const res = await vibex.app.settings();
    const values = (res && res.values) || {};
    if (typeof values.defaultSchema === "string" && values.defaultSchema.trim()) {
      const nextSchema = values.defaultSchema.trim();
      defaultSchema.set(nextSchema);
      if (!schemaInput().trim()) schemaInput.set(nextSchema);
    }
    const rawMax = Number(values.maxRows);
    if (Number.isFinite(rawMax) && rawMax >= 1) {
      maxRows.set(Math.min(1000, Math.floor(rawMax)));
    }
    if (typeof values.strictReadOnly === "boolean") {
      strictReadOnly.set(values.strictReadOnly);
    }
  } catch {
    // Keep defaults
  }
}

async function refreshConnectionStatus() {
  const [secRes, mcpRes] = await Promise.allSettled([
    vibex.secrets.has("databaseUrl"),
    vibex.mcp.status(),
  ]);
  if (secRes.status === "fulfilled" && secRes.value) {
    hasDatabaseUrl.set(Boolean(secRes.value.configured || secRes.value.has));
  }
  if (mcpRes.status === "fulfilled" && mcpRes.value && Array.isArray(mcpRes.value.servers)) {
    mcpServers.set(mcpRes.value.servers);
  }
}

async function refreshTables(bypassCache) {
  statusError.set("");
  isBusy.set(true);
  try {
    const res = await fetchTables(schemaInput(), Boolean(bypassCache));
    tables.set(res.tables);
    if (bypassCache) {
      vibex.ui
        .toast({ title: t("appTitle"), message: t("toastRefreshed"), level: "info" })
        .catch(() => {});
    }
  } catch (err) {
    statusError.set(err && err.message ? err.message : String(err));
  } finally {
    isBusy.set(false);
  }
}

async function inspectTable(item) {
  if (!item || !item.name) return;
  statusError.set("");
  selectedTableName.set(item.name);
  isBusy.set(true);
  try {
    const detail = await fetchTableDetail(item.schema || schemaInput(), item.name, false);
    selectedTableDetail.set(detail);
  } catch (err) {
    statusError.set(err && err.message ? err.message : String(err));
  } finally {
    isBusy.set(false);
  }
}

async function previewTableRows(detail) {
  if (!detail) return;
  const previewLimit = Math.min(25, maxRows());
  const sql =
    "SELECT *\nFROM " +
    quotePgIdent(detail.schema) +
    "." +
    quotePgIdent(detail.table) +
    "\nLIMIT " +
    previewLimit +
    ";";
  sqlDraft.set(sql);
  activeTab.set("sql");
  await runEditorQuery();
}

async function runEditorQuery() {
  statusError.set("");
  isBusy.set(true);
  try {
    const sql = sqlDraft();
    vibex.storage.set(KV_LAST_SQL_KEY, sql).catch(() => {});
    const res = await executeReadonlyQuery(sql, maxRows());
    queryResult.set({ kind: "query", ...res });
    queryMarkdown.set(formatRowsAsMarkdown(res.columns, res.rows));
  } catch (err) {
    statusError.set(err && err.message ? err.message : String(err));
  } finally {
    isBusy.set(false);
  }
}

async function runEditorExplain() {
  statusError.set("");
  isBusy.set(true);
  try {
    const res = await executeExplainQuery(sqlDraft());
    queryResult.set({ kind: "explain", ...res });
    queryMarkdown.set("```json\n" + JSON.stringify(res.plan, null, 2).slice(0, 6000) + "\n```");
  } catch (err) {
    statusError.set(err && err.message ? err.message : String(err));
  } finally {
    isBusy.set(false);
  }
}

async function sendSelectedSchemaToAgent() {
  const detail = selectedTableDetail();
  if (!detail) return;
  try {
    const md = formatSchemaMarkdown(detail);
    await vibex.agent.sendMessage({ text: md.slice(0, 6500) });
    await vibex.ui.toast({
      title: t("appTitle"),
      message: t("toastSentSchema"),
      level: "success",
    });
  } catch (err) {
    statusError.set(err && err.message ? err.message : String(err));
  }
}

async function sendQueryResultToAgent() {
  const res = queryResult();
  if (!res) return;
  try {
    const message =
      "PostgreSQL Read-Only Query Result:\n```sql\n" +
      res.executedSql +
      "\n```\n\n" +
      queryMarkdown().slice(0, 5500);
    await vibex.agent.sendMessage({ text: message });
    await vibex.ui.toast({
      title: t("appTitle"),
      message: t("toastSentResult"),
      level: "success",
    });
  } catch (err) {
    statusError.set(err && err.message ? err.message : String(err));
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
      const raw = locRes.value.locale || locRes.value.bcp47 || locRes.value.language;
      if (raw) activeLocale.set(resolveLocaleKey(raw));
    }
    if (themeRes.status === "fulfilled" && themeRes.value && typeof themeRes.value.isDark === "boolean") {
      isDarkTheme.set(themeRes.value.isDark);
    }
    if (wsRes.status === "fulfilled" && wsRes.value && wsRes.value.projectName) {
      workspaceName.set(String(wsRes.value.projectName));
    }
  }

  const [logRes, sqlRes] = await Promise.allSettled([
    vibex.storage.get(KV_TOOL_LOG_KEY),
    vibex.storage.get(KV_LAST_SQL_KEY),
  ]);
  if (logRes.status === "fulfilled" && Array.isArray(logRes.value)) {
    toolLog.set(logRes.value);
  }
  if (initialBoot && sqlRes.status === "fulfilled" && typeof sqlRes.value === "string" && sqlRes.value.trim()) {
    sqlDraft.set(sqlRes.value);
  }

  if (initialBoot) {
    await loadSettings();
    schemaInput.set(defaultSchema());
    await refreshConnectionStatus();
    if (hasDatabaseUrl()) {
      refreshTables(false).catch(() => {});
    }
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
  if (cmd === "postgres.refresh-schema") {
    activeTab.set("tables");
    refreshTables(true).catch(() => {});
  } else if (cmd === "postgres.run-query") {
    activeTab.set("sql");
    runEditorQuery().catch(() => {});
  } else if (cmd === "postgres.send-schema-to-agent") {
    sendSelectedSchemaToAgent().catch(() => {});
  }
});

host.on("hook.triggered", () => {
  refreshConnectionStatus().catch(() => {});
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
  if (payload && payload.projectName) {
    workspaceName.set(String(payload.projectName));
  }
});

host.on("settings.changed", () => {
  tablesCache.clear();
  describeCache.clear();
  updateCacheStats();
  loadSettings()
    .then(() => refreshConnectionStatus())
    .then(() => {
      if (hasDatabaseUrl()) return refreshTables(true);
      return null;
    })
    .catch(() => {});
});

host.on("visibility", (state) => {
  if (state !== "hidden") {
    hydrateFromHost(false).catch(() => {});
  }
});

// ---------------------------------------------------------------------------
// Native GPUI UI Components
// ---------------------------------------------------------------------------

function statusChip() {
  return View({
    class: "px-2 py-0.5 rounded-full flex-row items-center gap-1",
    get style() {
      const ok = hasDatabaseUrl();
      const dark = isDarkTheme();
      return {
        backgroundColor: ok
          ? dark
            ? "rgba(16,185,129,0.16)"
            : "rgba(5,150,105,0.12)"
          : dark
            ? "rgba(245,158,11,0.16)"
            : "rgba(217,119,6,0.12)",
        borderWidth: 1,
        borderColor: ok ? "#10b981" : "#f59e0b",
      };
    },
    children: Text({
      class: "text-[10.5px] font-semibold",
      get style() {
        return { color: hasDatabaseUrl() ? "#10b981" : "#f59e0b" };
      },
      children: () => (hasDatabaseUrl() ? t("statusReady") : t("statusSetup")),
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
        children: Button({
          class: "h-8 px-3 rounded-lg bg-primary items-center justify-center",
          onPress: () =>
            refreshConnectionStatus().then(() => {
              if (hasDatabaseUrl()) refreshTables(true);
            }),
          children: Text({
            class: "text-xs font-semibold text-primary-foreground",
            children: () => t("recheckBtn"),
          }),
        }),
      }),
    ],
  });
}

function renderTableInspector() {
  return cond(
    () => selectedTableDetail() !== null,
    () =>
      View({
        class: "p-3 rounded-xl bg-card border border-border flex-col gap-2",
        children: [
          View({
            class: "flex-row items-center justify-between gap-2",
            children: [
              Text({
                class: "text-xs font-semibold text-foreground",
                children: () => {
                  const d = selectedTableDetail();
                  return d ? d.schema + "." + d.table + " (" + d.columnCount + ")" : "";
                },
              }),
              View({
                class: "flex-row items-center gap-1.5",
                children: [
                  Button({
                    class: "h-7 px-2.5 rounded-lg bg-primary items-center justify-center",
                    onPress: () => sendSelectedSchemaToAgent(),
                    children: Text({
                      class: "text-[11px] font-semibold text-primary-foreground",
                      children: () => t("sendSchemaBtn"),
                    }),
                  }),
                  Button({
                    class: "h-7 px-2.5 rounded-lg bg-secondary items-center justify-center",
                    onPress: () => previewTableRows(selectedTableDetail()),
                    children: Text({
                      class: "text-[11px] font-medium text-secondary-foreground",
                      children: () => t("previewRowsBtn"),
                    }),
                  }),
                ],
              }),
            ],
          }),
          Text({
            class: "text-[11px] font-semibold text-muted-foreground",
            children: () => t("columnsHeading"),
          }),
          View({
            class: "flex-col gap-1",
            children: each(
              () => (selectedTableDetail() ? selectedTableDetail().columns : []),
              (col) =>
                View({
                  class: "px-2 py-1 rounded-lg bg-muted flex-row items-center justify-between gap-2",
                  children: [
                    Text({
                      class: "text-[11px] font-semibold text-foreground",
                      children: () => col().name,
                    }),
                    Text({
                      class: "text-[10.5px] text-muted-foreground",
                      children: () =>
                        col().dataType +
                        " · " +
                        (col().nullable ? t("nullableYes") : t("nullableNo")),
                    }),
                  ],
                }),
              (col) => col.name + "-" + col.position,
            ),
          }),
          cond(
            () => selectedTableDetail() && selectedTableDetail().indexes.length > 0,
            () =>
              View({
                class: "flex-col gap-1 pt-1",
                children: [
                  Text({
                    class: "text-[11px] font-semibold text-muted-foreground",
                    children: () => t("indexesHeading"),
                  }),
                  each(
                    () => (selectedTableDetail() ? selectedTableDetail().indexes : []),
                    (idx) =>
                      View({
                        class: "px-2 py-1 rounded-lg bg-background border border-border flex-col gap-0.5",
                        children: [
                          Text({
                            class: "text-[11px] font-semibold text-foreground",
                            children: () => idx().name,
                          }),
                          Text({
                            class: "text-[10px] text-muted-foreground",
                            children: () => idx().definition,
                          }),
                        ],
                      }),
                    (idx) => idx.name,
                  ),
                ],
              }),
            () => null,
          ),
        ],
      }),
    () => null,
  );
}

function renderTablesTab() {
  return View({
    class: "flex-1 flex-col gap-2.5",
    children: cond(
      () => !hasDatabaseUrl(),
      () => renderSetupCard(),
      () =>
        View({
          class: "flex-1 flex-col gap-2",
          children: [
            View({
              class: "flex-row items-center gap-1.5",
              children: [
                Input({
                  class: "w-[92px] h-8 px-2 rounded-lg border border-input bg-background text-xs text-foreground",
                  get placeholder() {
                    return t("schemaLabel");
                  },
                  get value() {
                    return schemaInput();
                  },
                  onChange: (ev) => schemaInput.set(inputText(ev)),
                  onSubmit: () => refreshTables(true),
                }),
                Input({
                  class: "flex-1 h-8 px-2.5 rounded-lg border border-input bg-background text-xs text-foreground",
                  get placeholder() {
                    return t("filterPlaceholder");
                  },
                  get value() {
                    return tableFilter();
                  },
                  onChange: (ev) => tableFilter.set(inputText(ev)),
                }),
                Button({
                  class: "h-8 px-3 rounded-lg bg-primary items-center justify-center",
                  onPress: () => refreshTables(true),
                  children: Text({
                    class: "text-xs font-semibold text-primary-foreground",
                    children: () => (isBusy() ? "…" : t("loadTablesBtn")),
                  }),
                }),
              ],
            }),
            Scroll({
              class: "flex-1",
              contentClass: "flex-col gap-2 pb-3",
              children: [
                renderTableInspector(),
                cond(
                  () => filteredTables().length > 0,
                  () =>
                    View({
                      class: "flex-col gap-1.5",
                      children: each(
                        () => filteredTables(),
                        (item) =>
                          Button({
                            class: "p-2.5 rounded-xl border flex-row items-center justify-between gap-2",
                            get style() {
                              const active = selectedTableName() === item().name;
                              const dark = isDarkTheme();
                              return {
                                backgroundColor: active
                                  ? dark
                                    ? "rgba(59,130,246,0.16)"
                                    : "rgba(37,99,235,0.09)"
                                  : undefined,
                                borderColor: active ? "#3b82f6" : undefined,
                              };
                            },
                            onPress: () => inspectTable(item()),
                            children: [
                              View({
                                class: "flex-1 flex-col items-start gap-0.5",
                                children: [
                                  Text({
                                    class: "text-xs font-semibold text-foreground",
                                    children: () => item().name,
                                  }),
                                  Text({
                                    class: "text-[10.5px] text-muted-foreground",
                                    children: () => {
                                      const row = item();
                                      const parts = [row.type === "VIEW" ? "VIEW" : "TABLE"];
                                      if (row.estimatedRows !== null) {
                                        parts.push(t("rowsApprox", { n: row.estimatedRows }));
                                      }
                                      if (row.totalSize) parts.push(row.totalSize);
                                      return parts.join(" · ");
                                    },
                                  }),
                                ],
                              }),
                              Text({
                                class: "text-[11px] text-muted-foreground",
                                children: "›",
                              }),
                            ],
                          }),
                        (item) => item.schema + "." + item.name,
                      ),
                    }),
                  () =>
                    Text({
                      class: "text-xs text-muted-foreground py-2",
                      children: () => t("emptyTables"),
                    }),
                ),
              ],
            }),
          ],
        }),
    ),
  });
}

function renderSqlTab() {
  const sampleQueries = [
    {
      label: () => t("sampleTables"),
      sql: () =>
        "SELECT table_name, table_type\nFROM information_schema.tables\nWHERE table_schema = " +
        quoteSqlLiteral(schemaInput() || defaultSchema()) +
        "\nORDER BY table_name;",
    },
    {
      label: () => t("sampleSizes"),
      sql: () =>
        "SELECT relname AS table_name, n_live_tup AS est_rows,\n  pg_size_pretty(pg_total_relation_size(relid)) AS total_size\nFROM pg_stat_user_tables\nORDER BY pg_total_relation_size(relid) DESC;",
    },
    {
      label: () => t("sampleActivity"),
      sql: () =>
        "SELECT state, count(*) AS connections\nFROM pg_stat_activity\nGROUP BY state\nORDER BY connections DESC;",
    },
  ];

  return View({
    class: "flex-1 flex-col gap-2",
    children: cond(
      () => !hasDatabaseUrl(),
      () => renderSetupCard(),
      () =>
        View({
          class: "flex-1 flex-col gap-2",
          children: [
            // Read-Only Safety Badge
            View({
              class: "px-2.5 py-1.5 rounded-lg border flex-row items-center justify-between gap-2",
              get style() {
                return {
                  backgroundColor: isDarkTheme()
                    ? "rgba(16,185,129,0.12)"
                    : "rgba(5,150,105,0.08)",
                  borderColor: "#10b981",
                };
              },
              children: Text({
                class: "text-[11px] font-semibold",
                style: { color: "#10b981" },
                children: () =>
                  strictReadOnly()
                    ? t("guardBadgeStrict", { n: maxRows() })
                    : t("guardBadgeRelaxed", { n: maxRows() }),
              }),
            }),

            // Quick Sample Query Pills
            View({
              class: "flex-row flex-wrap items-center gap-1.5",
              children: sampleQueries.map((sample) =>
                Button({
                  class: "h-6 px-2 rounded-md bg-muted items-center justify-center",
                  onPress: () => sqlDraft.set(sample.sql()),
                  children: Text({
                    class: "text-[10.5px] font-medium text-foreground",
                    children: sample.label,
                  }),
                }),
              ),
            }),

            // SQL Input
            Input({
              multiline: true,
              class: "w-full min-h-[100px] p-2.5 rounded-xl border border-input bg-background text-xs text-foreground",
              get placeholder() {
                return t("sqlPlaceholder");
              },
              get value() {
                return sqlDraft();
              },
              onChange: (ev) => sqlDraft.set(inputText(ev)),
            }),

            // Action Buttons
            View({
              class: "flex-row items-center gap-1.5",
              children: [
                Button({
                  class: "h-8 px-3 rounded-lg bg-primary items-center justify-center",
                  onPress: () => runEditorQuery(),
                  children: Text({
                    class: "text-xs font-semibold text-primary-foreground",
                    children: () => (isBusy() ? "…" : t("runSqlBtn")),
                  }),
                }),
                Button({
                  class: "h-8 px-2.5 rounded-lg bg-secondary items-center justify-center",
                  onPress: () => runEditorExplain(),
                  children: Text({
                    class: "text-xs font-medium text-secondary-foreground",
                    children: () => t("explainBtn"),
                  }),
                }),
                cond(
                  () => queryResult() !== null,
                  () =>
                    Button({
                      class: "h-8 px-2.5 rounded-lg bg-muted items-center justify-center",
                      onPress: () => sendQueryResultToAgent(),
                      children: Text({
                        class: "text-xs font-medium text-foreground",
                        children: () => t("sendResultBtn"),
                      }),
                    }),
                  () => null,
                ),
              ],
            }),

            // Result Metadata + Preview
            cond(
              () => queryResult() !== null,
              () =>
                View({
                  class: "flex-1 flex-col gap-1.5",
                  children: [
                    Text({
                      class: "text-[11px] text-muted-foreground",
                      children: () => {
                        const r = queryResult();
                        if (!r) return "";
                        if (r.kind === "explain") {
                          return "EXPLAIN (FORMAT JSON) · " + r.elapsedMs + " ms";
                        }
                        return (
                          t("resultMeta", { rows: r.rowCount, ms: r.elapsedMs }) +
                          (r.truncated ? t("resultTruncated", { n: r.effectiveLimit }) : "")
                        );
                      },
                    }),
                    Scroll({
                      class: "flex-1 rounded-xl bg-card border border-border",
                      contentClass: "p-3",
                      children: TextView({
                        get markdown() {
                          return queryMarkdown() || t("emptyResult");
                        },
                      }),
                    }),
                  ],
                }),
              () =>
                View({
                  class: "p-3.5 rounded-xl bg-card border border-border",
                  children: Text({
                    class: "text-xs text-muted-foreground",
                    children: () => t("emptyResult"),
                  }),
                }),
            ),
          ],
        }),
    ),
  });
}

const TOOL_SPECS = [
  {
    name: "plugin__postgres-studio-connector__list_tables",
    desc: "List schema tables & views via information_schema (warm-pool cached)",
  },
  {
    name: "plugin__postgres-studio-connector__describe_table",
    desc: "Inspect columns, data types, constraints & indexes for a table",
  },
  {
    name: "plugin__postgres-studio-connector__run_readonly_query",
    desc: "Execute guarded read-only SQL with automatic LIMIT bounds",
  },
  {
    name: "plugin__postgres-studio-connector__explain_query",
    desc: "Run EXPLAIN (FORMAT JSON) safely without ANALYZE side effects",
  },
];

function renderMcpTab() {
  return Scroll({
    class: "flex-1",
    contentClass: "flex-col gap-2 pb-3",
    children: [
      Text({
        class: "text-xs font-semibold text-foreground",
        children: () => t("mcpHeading"),
      }),
      Text({
        class: "text-[11px] text-muted-foreground",
        children: () => t("mcpSub"),
      }),
      View({
        class: "flex-col gap-1.5",
        children: each(
          () =>
            mcpServers().length > 0
              ? mcpServers()
              : [
                  {
                    id: MCP_SERVER_ID,
                    displayName: "PostgreSQL Read-Only MCP",
                    transport: "stdio",
                    exposeToAgentsByDefault: true,
                  },
                ],
          (srv) =>
            View({
              class: "p-2.5 rounded-xl bg-card border border-border flex-col gap-1",
              children: [
                View({
                  class: "flex-row items-center justify-between gap-2",
                  children: [
                    Text({
                      class: "text-xs font-semibold text-foreground",
                      children: () => srv().displayName || srv().id,
                    }),
                    Text({
                      class: "text-[10.5px] font-semibold text-muted-foreground",
                      children: () => String(srv().transport || "stdio").toUpperCase(),
                    }),
                  ],
                }),
                Text({
                  class: "text-[10.5px] text-muted-foreground",
                  children: () =>
                    "ID: " +
                    srv().id +
                    " · npx -y @modelcontextprotocol/server-postgres ${secret:databaseUrl}",
                }),
              ],
            }),
          (srv) => srv.id,
        ),
      }),
      View({
        class: "p-2.5 rounded-xl bg-card border border-border flex-row items-center justify-between gap-2",
        children: [
          Text({
            class: "text-[11px] text-muted-foreground",
            children: () =>
              t("cacheInfo", { t: cacheStats().tables, d: cacheStats().describes }),
          }),
          Button({
            class: "h-7 px-2.5 rounded-lg bg-secondary items-center justify-center",
            onPress: () => {
              tablesCache.clear();
              describeCache.clear();
              updateCacheStats();
              vibex.ui
                .toast({ title: t("appTitle"), message: t("toastCacheCleared"), level: "info" })
                .catch(() => {});
            },
            children: Text({
              class: "text-[11px] font-medium text-secondary-foreground",
              children: () => t("clearCacheBtn"),
            }),
          }),
        ],
      }),
      Text({
        class: "text-xs font-semibold text-foreground pt-1",
        children: () => t("toolsHeading"),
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
                      children: () =>
                        entry().at +
                        " · " +
                        entry().toolName +
                        (entry().status === "error" ? " (err)" : ""),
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
    { id: "tables", label: () => t("tabTables") },
    { id: "sql", label: () => t("tabSql") },
    { id: "mcp", label: () => t("tabMcp") },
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
              refreshConnectionStatus().then(() => {
                if (hasDatabaseUrl()) return refreshTables(true);
                return null;
              }),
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
                backgroundColor: isDarkTheme()
                  ? "rgba(239,68,68,0.14)"
                  : "rgba(220,38,38,0.09)",
                borderColor: "#ef4444",
              };
            },
            children: Text({
              class: "text-[11px]",
              style: { color: "#ef4444" },
              children: () => t("errorPrefix") + ": " + statusError(),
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

      // Tab Content
      cond(
        () => activeTab() === "tables",
        () => renderTablesTab(),
        () =>
          cond(
            () => activeTab() === "sql",
            () => renderSqlTab(),
            () => renderMcpTab(),
          ),
      ),
    ],
  });
}

mount(() => App());
hydrateFromHost(true).catch(() => {});

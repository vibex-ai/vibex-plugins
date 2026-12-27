import { host, vibex } from "@vibex-ai/api";

// Official Vibex PostgreSQL Studio Connector v0.1.0 — Headless Warm-Pool Worker
// Bridges `vibex.mcp.callOwnTool` (persistent stdio `@modelcontextprotocol/server-postgres`
// subprocess pool with OS Keychain `${secret:databaseUrl}` injection) with a strict
// read-only SQL lexer/guard and an in-memory warm-pool schema cache.

const MCP_SERVER_ID = "postgres-mcp";
const MCP_QUERY_TOOL = "query";
const CACHE_TTL_MS = 60 * 1000;
const KV_TOOL_LOG_KEY = "pg:tool_log:v1";

const DEFAULT_SETTINGS = {
  defaultSchema: "public",
  maxRows: 100,
  strictReadOnly: true,
};

// Warm-pool in-memory caches (survive across tool calls within the pooled QuickJS worker)
const tablesCache = new Map(); // schema -> { expiresAt, data }
const describeCache = new Map(); // "schema.table" -> { expiresAt, data }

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

// ---------------------------------------------------------------------------
// Strict Character-Level PostgreSQL Lexer & Read-Only Guard
// ---------------------------------------------------------------------------

function isIdentStart(ch) {
  const code = ch.charCodeAt(0);
  return (
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    ch === "_"
  );
}

function isIdentPart(ch) {
  const code = ch.charCodeAt(0);
  return (
    isIdentStart(ch) ||
    (code >= 48 && code <= 57) ||
    ch === "$"
  );
}

function readDollarTag(sql, start) {
  if (sql[start] !== "$") return null;
  let j = start + 1;
  if (j < sql.length && sql[j] === "$") {
    return "$$";
  }
  if (j >= sql.length || !isIdentStart(sql[j])) {
    return null;
  }
  while (j < sql.length && isIdentPart(sql[j]) && sql[j] !== "$") {
    j += 1;
  }
  if (j < sql.length && sql[j] === "$") {
    return sql.slice(start, j + 1);
  }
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

    // Whitespace
    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === "\f") {
      i += 1;
      continue;
    }

    // Line comment: -- ...
    if (ch === "-" && next === "-") {
      i += 2;
      while (i < sql.length && sql[i] !== "\n") {
        i += 1;
      }
      continue;
    }

    // Nested block comment: /* ... */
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
      if (depth !== 0) {
        throw new Error("SQL guard rejected query: unterminated block comment");
      }
      continue;
    }

    // PostgreSQL E'...' escape string literal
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
      if (!closed) {
        throw new Error("SQL guard rejected query: unterminated escape string literal");
      }
      tokens.push({ type: "string", value: sql.slice(start, i), depth: parenDepth, start, end: i });
      continue;
    }

    // Single-quoted string literal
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
      if (!closed) {
        throw new Error("SQL guard rejected query: unterminated string literal");
      }
      tokens.push({ type: "string", value: sql.slice(start, i), depth: parenDepth, start, end: i });
      continue;
    }

    // Double-quoted identifier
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
      if (!closed) {
        throw new Error("SQL guard rejected query: unterminated quoted identifier");
      }
      tokens.push({ type: "quoted_ident", value: sql.slice(start, i), depth: parenDepth, start, end: i });
      continue;
    }

    // PostgreSQL dollar-quoted string: $$...$$ or $tag$...$tag$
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

    // Semicolon statement separator
    if (ch === ";") {
      tokens.push({ type: "semi", value: ";", depth: parenDepth, start: i, end: i + 1 });
      i += 1;
      continue;
    }

    // Parentheses
    if (ch === "(") {
      tokens.push({ type: "lparen", value: "(", depth: parenDepth, start: i, end: i + 1 });
      parenDepth += 1;
      i += 1;
      continue;
    }
    if (ch === ")") {
      parenDepth -= 1;
      if (parenDepth < 0) {
        throw new Error("SQL guard rejected query: unmatched closing parenthesis");
      }
      tokens.push({ type: "rparen", value: ")", depth: parenDepth, start: i, end: i + 1 });
      i += 1;
      continue;
    }

    // Unquoted keyword or identifier
    if (isIdentStart(ch)) {
      const start = i;
      i += 1;
      while (i < sql.length && isIdentPart(sql[i])) {
        i += 1;
      }
      const raw = sql.slice(start, i);
      tokens.push({
        type: "word",
        value: raw,
        upper: raw.toUpperCase(),
        depth: parenDepth,
        start,
        end: i,
      });
      continue;
    }

    // Numbers or punctuation
    const start = i;
    i += 1;
    tokens.push({ type: "punct", value: ch, depth: parenDepth, start, end: i });
  }

  if (parenDepth !== 0) {
    throw new Error("SQL guard rejected query: unbalanced parentheses");
  }

  return tokens;
}

function guardReadOnlySql(rawSql, options = {}) {
  const {
    strictReadOnly = true,
    allowExplainAnalyze = false,
    autoLimit = null,
  } = options;

  const trimmedInput = String(rawSql || "").trim();
  if (!trimmedInput) {
    throw new Error("SQL query is empty");
  }
  if (trimmedInput.length > 20000) {
    throw new Error("SQL query exceeds maximum length (20,000 characters)");
  }

  const tokens = tokenizeSql(trimmedInput);
  if (tokens.length === 0) {
    throw new Error("SQL query contains only comments or whitespace");
  }

  // Reject stacked statements (any semicolon before the final token).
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
  if (cleanTokens.length === 0) {
    throw new Error("SQL query is empty");
  }

  const first = cleanTokens[0];
  if (first.type !== "word" || !ALLOWED_LEADING_KEYWORDS.has(first.upper)) {
    throw new Error(
      "SQL guard rejected statement starting with `" +
        first.value +
        "`. Only read-only SELECT, WITH, SHOW, EXPLAIN, VALUES, or TABLE queries are allowed.",
    );
  }

  // Scan all tokens for forbidden mutating keywords, locking clauses, and dangerous functions.
  for (let idx = 0; idx < cleanTokens.length; idx += 1) {
    const tok = cleanTokens[idx];
    if (tok.type !== "word") continue;

    if (FORBIDDEN_KEYWORDS.has(tok.upper)) {
      throw new Error(
        "SQL guard rejected forbidden write/DDL keyword `" + tok.upper + "` in read-only mode",
      );
    }

    if (strictReadOnly && FORBIDDEN_FUNCTIONS.has(tok.upper)) {
      throw new Error(
        "SQL guard rejected restricted administrative function `" + tok.value + "`",
      );
    }

    // Block row-locking clauses (FOR UPDATE / FOR NO KEY UPDATE / FOR SHARE / FOR KEY SHARE)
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
        throw new Error("SQL guard rejected row-locking `FOR " + nextTok.upper + "` clause");
      }
    }
  }

  // Inspect EXPLAIN statements carefully to block EXPLAIN ANALYZE side effects.
  let explainBodyStart = null;
  if (first.upper === "EXPLAIN") {
    let cursor = 1;
    // Parenthesized options: EXPLAIN (FORMAT JSON, COSTS TRUE, ...)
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
        } else if (tok.type === "word" && (tok.upper === "ANALYZE" || tok.upper === "ANALYSE")) {
          if (!allowExplainAnalyze) {
            throw new Error(
              "SQL guard rejected `EXPLAIN ANALYZE` to prevent execution side effects",
            );
          }
        }
        cursor += 1;
      }
    } else {
      // Legacy syntax: EXPLAIN [ANALYZE] [VERBOSE] <stmt>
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
          throw new Error(
            "SQL guard rejected `EXPLAIN ANALYZE` to prevent execution side effects",
          );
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
      throw new Error(
        "SQL guard rejected EXPLAIN target `" +
          cleanTokens[cursor].value +
          "`; only SELECT/WITH/VALUES/TABLE can be explained",
      );
    }
    explainBodyStart = cleanTokens[cursor].start;
  }

  let normalizedSql =
    trailingSemiStart >= 0
      ? trimmedInput.slice(0, trailingSemiStart).trim()
      : trimmedInput;

  // Auto-append LIMIT for SELECT / WITH / VALUES / TABLE when missing at top level.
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
      explainBodyStart !== null
        ? normalizedSql.slice(explainBodyStart).trim()
        : normalizedSql,
  };
}

// ---------------------------------------------------------------------------
// Helpers: Settings, Secret Check, Safe Identifier Quoting & MCP Parsing
// ---------------------------------------------------------------------------

function quoteSqlLiteral(str) {
  return "'" + String(str || "").split("'").join("''") + "'";
}

function sanitizeIdentifierParam(raw, fallback, label) {
  const cleaned = String(raw == null ? "" : raw).trim() || fallback;
  if (!cleaned) {
    throw new Error(label + " is required");
  }
  if (cleaned.length > 128) {
    throw new Error(label + " exceeds maximum identifier length (128)");
  }
  for (let i = 0; i < cleaned.length; i += 1) {
    const code = cleaned.charCodeAt(i);
    if (code < 32 || code === 127) {
      throw new Error(label + " contains invalid control characters");
    }
  }
  return cleaned;
}

async function loadSettings() {
  try {
    const res = await vibex.app.settings();
    const values = (res && res.values) || {};
    const defaultSchema =
      typeof values.defaultSchema === "string" && values.defaultSchema.trim()
        ? values.defaultSchema.trim()
        : DEFAULT_SETTINGS.defaultSchema;
    const rawMax = Number(values.maxRows);
    const maxRows =
      Number.isFinite(rawMax) && rawMax >= 1
        ? Math.min(1000, Math.floor(rawMax))
        : DEFAULT_SETTINGS.maxRows;
    const strictReadOnly =
      typeof values.strictReadOnly === "boolean"
        ? values.strictReadOnly
        : DEFAULT_SETTINGS.strictReadOnly;
    return { defaultSchema, maxRows, strictReadOnly };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

async function ensureDatabaseConfigured() {
  const sec = await vibex.secrets.has("databaseUrl");
  const ok = Boolean(sec && (sec.configured || sec.has));
  if (!ok) {
    throw new Error(
      "PostgreSQL `databaseUrl` is not configured. Add a read-only PostgreSQL URI in Config Center -> Plugins -> PostgreSQL Studio Connector -> Settings.",
    );
  }
}

function parseMcpQueryResult(raw) {
  if (raw == null) {
    return { rows: [], columns: [], rawText: "" };
  }
  if (raw.isError) {
    const errText = Array.isArray(raw.content)
      ? raw.content
          .map((part) => (part && typeof part.text === "string" ? part.text : ""))
          .filter(Boolean)
          .join("\n")
      : String(raw.error || raw.message || "PostgreSQL MCP query returned an error");
    throw new Error(errText || "PostgreSQL MCP query returned an error");
  }

  let parsed = null;
  let rawText = "";

  if (Array.isArray(raw.content)) {
    rawText = raw.content
      .map((part) => (part && typeof part.text === "string" ? part.text : ""))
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
  if (Array.isArray(parsed)) {
    rows = parsed;
  } else if (parsed && Array.isArray(parsed.rows)) {
    rows = parsed.rows;
  } else if (parsed && typeof parsed === "object") {
    rows = [parsed];
  } else if (rawText) {
    rows = [{ result: rawText }];
  }

  const columnSet = new Set();
  for (const row of rows) {
    if (row && typeof row === "object" && !Array.isArray(row)) {
      for (const key of Object.keys(row)) {
        columnSet.add(key);
      }
    }
  }

  return {
    rows,
    columns: Array.from(columnSet),
    rawText,
  };
}

async function execMcpSql(sql) {
  await ensureDatabaseConfigured();
  const raw = await vibex.mcp.callOwnTool({
    serverId: MCP_SERVER_ID,
    name: MCP_QUERY_TOOL,
    arguments: { sql },
  });
  return parseMcpQueryResult(raw);
}

// ---------------------------------------------------------------------------
// Core Tool Implementations (Warm-Pool Cached & Read-Only Guarded)
// ---------------------------------------------------------------------------

async function listTables(args, settings) {
  const schema = sanitizeIdentifierParam(args && args.schema, settings.defaultSchema, "schema");
  const bypassCache = Boolean(args && args.refresh);
  const now = Date.now();

  if (!bypassCache) {
    const hit = tablesCache.get(schema);
    if (hit && hit.expiresAt > now) {
      return {
        ...hit.data,
        cached: true,
        cacheTtlRemainingMs: hit.expiresAt - now,
      };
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
    // Fallback query without pg_total_relation_size for views or restricted roles.
    const fallbackSql =
      "SELECT table_schema, table_name, table_type " +
      "FROM information_schema.tables " +
      "WHERE table_schema = " +
      quoteSqlLiteral(schema) +
      " ORDER BY table_type, table_name LIMIT 250";
    parsed = await execMcpSql(fallbackSql);
  }

  const tables = parsed.rows.map((r) => ({
    schema: String(r.table_schema || schema),
    name: String(r.table_name || ""),
    type: String(r.table_type || "BASE TABLE"),
    estimatedRows: r.estimated_rows != null ? Number(r.estimated_rows) : null,
    totalSize: r.total_size != null ? String(r.total_size) : null,
  }));

  const payload = {
    schema,
    count: tables.length,
    tables,
    cached: false,
  };
  tablesCache.set(schema, { expiresAt: now + CACHE_TTL_MS, data: payload });
  return payload;
}

async function describeTable(args, settings) {
  const schema = sanitizeIdentifierParam(args && args.schema, settings.defaultSchema, "schema");
  const table = sanitizeIdentifierParam(args && args.table, "", "table");
  const bypassCache = Boolean(args && args.refresh);
  const cacheKey = schema + "." + table;
  const now = Date.now();

  if (!bypassCache) {
    const hit = describeCache.get(cacheKey);
    if (hit && hit.expiresAt > now) {
      return {
        ...hit.data,
        cached: true,
        cacheTtlRemainingMs: hit.expiresAt - now,
      };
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

  describeCache.set(cacheKey, { expiresAt: now + CACHE_TTL_MS, data: payload });
  return payload;
}

async function runReadonlyQuery(args, settings) {
  const requestedLimit = Number(args && args.limit);
  const effectiveLimit =
    Number.isFinite(requestedLimit) && requestedLimit >= 1
      ? Math.min(settings.maxRows, Math.floor(requestedLimit))
      : settings.maxRows;

  const guarded = guardReadOnlySql(args && args.sql, {
    strictReadOnly: settings.strictReadOnly,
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

async function explainQuery(args, settings) {
  const guarded = guardReadOnlySql(args && args.sql, {
    strictReadOnly: settings.strictReadOnly,
    allowExplainAnalyze: false,
    autoLimit: null,
  });

  const targetSql = guarded.explainInnerSql;
  if (!targetSql) {
    throw new Error("SQL query to explain is empty");
  }

  const explainSql = "EXPLAIN (FORMAT JSON) " + targetSql;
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
// Tool Invocation Telemetry & Host Event Listeners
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
        summary: String(summary || "").slice(0, 160),
        at: new Date().toISOString().slice(11, 19),
      },
      ...list,
    ].slice(0, 20);
    await vibex.storage.set(KV_TOOL_LOG_KEY, next);
  } catch {
    // Non-fatal telemetry failure
  }
}

host.on("agent.tool.invoke", async (payload) => {
  const callId = payload && payload.callId;
  const toolName = payload && payload.toolName;
  const args = (payload && payload.arguments) || {};
  if (!callId || !toolName) return;

  try {
    const settings = await loadSettings();
    let result;
    if (toolName === "list_tables") {
      result = await listTables(args, settings);
      await recordToolInvocation(
        toolName,
        "ok",
        result.schema + ": " + result.count + " tables" + (result.cached ? " (cached)" : ""),
      );
    } else if (toolName === "describe_table") {
      result = await describeTable(args, settings);
      await recordToolInvocation(
        toolName,
        "ok",
        result.schema + "." + result.table + " (" + result.columnCount + " cols)",
      );
    } else if (toolName === "run_readonly_query") {
      result = await runReadonlyQuery(args, settings);
      await recordToolInvocation(
        toolName,
        "ok",
        result.rowCount + " rows in " + result.elapsedMs + "ms",
      );
    } else if (toolName === "explain_query") {
      result = await explainQuery(args, settings);
      await recordToolInvocation(
        toolName,
        "ok",
        "EXPLAIN (FORMAT JSON) in " + result.elapsedMs + "ms",
      );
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
      // Ignore if host already timed out
    }
  }
});

host.on("settings.changed", () => {
  tablesCache.clear();
  describeCache.clear();
});

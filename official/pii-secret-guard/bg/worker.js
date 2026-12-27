import { host, vibex } from "@vibex-ai/api";

// Official Vibex PII & Secret Guard — Headless Warm QuickJS Worker.
// Mirrors the compiled Rust WebAssembly 1.0 filter (`wasm/pii-guard.wasm`) rules
// so Agents and diagnostic tools can dry-run redaction policies locally without
// echoing plaintext secrets.

const KV_STATS_KEY = "pii_guard:stats:v1";
const KV_TOOL_LOG_KEY = "pii_guard:tool_log:v1";

let cachedPolicy = null;
let cachedPolicyAt = 0;
const POLICY_TTL_MS = 10_000;

function parseCustomKeywords(raw) {
  if (Array.isArray(raw)) {
    return raw.map((s) => String(s || "").trim()).filter((s) => s.length >= 3).slice(0, 16);
  }
  return String(raw || "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length >= 3)
    .slice(0, 16);
}

async function loadPolicy(force = false) {
  const now = Date.now();
  if (!force && cachedPolicy && now - cachedPolicyAt < POLICY_TTL_MS) {
    return cachedPolicy;
  }
  let values = {};
  try {
    const res = await vibex.app.settings();
    values = (res && res.values) || {};
  } catch {
    values = {};
  }
  cachedPolicy = {
    mode: values.mode === "block" ? "block" : "redact",
    redactApiKeys: values.redactApiKeys !== false,
    redactPrivateKeys: values.redactPrivateKeys !== false,
    redactPhones: values.redactPhones !== false,
    redactEmails: values.redactEmails !== false,
    customKeywords: parseCustomKeywords(values.customKeywords),
    showStatusBadge: values.showStatusBadge !== false,
  };
  cachedPolicyAt = now;
  return cachedPolicy;
}

function scanAndRedactText(input, policy) {
  let out = String(input || "");
  const counts = {};

  function record(category, n) {
    if (n > 0) {
      counts[category] = (counts[category] || 0) + n;
    }
  }

  function replaceAllRegex(regex, label, category) {
    let hits = 0;
    out = out.replace(regex, () => {
      hits += 1;
      return label;
    });
    record(category, hits);
  }

  for (const kw of policy.customKeywords || []) {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    replaceAllRegex(new RegExp(escaped, "g"), "[REDACTED:CUSTOM]", "custom");
  }

  if (policy.redactPrivateKeys) {
    replaceAllRegex(
      /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)/g,
      "[REDACTED:PRIVATE_KEY]",
      "private_key",
    );
  }

  if (policy.redactApiKeys) {
    replaceAllRegex(/\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{16,}/g, "[REDACTED:API_KEY]", "api_key");
    replaceAllRegex(
      /\b(?:github_pat_|ghp_|gho_|ghu_|ghs_|ghr_)[A-Za-z0-9_]{16,}/g,
      "[REDACTED:GITHUB_TOKEN]",
      "github_token",
    );
    replaceAllRegex(/\bAKIA[A-Z0-9]{16}\b/g, "[REDACTED:AWS_KEY]", "aws_key");
    replaceAllRegex(/\bxox[bpar]-[A-Za-z0-9-]{12,}/g, "[REDACTED:SLACK_TOKEN]", "slack_token");
  }

  if (policy.redactPhones) {
    replaceAllRegex(/(?<!\d)1[3-9]\d{9}(?!\d)/g, "[REDACTED:PHONE]", "phone");
  }

  if (policy.redactEmails) {
    replaceAllRegex(
      /[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
      "[REDACTED:EMAIL]",
      "email",
    );
  }

  const totalMatches = Object.values(counts).reduce((a, b) => a + b, 0);
  return {
    action: totalMatches === 0 ? "allow" : policy.mode === "block" ? "block" : "mutate",
    totalMatches,
    categories: counts,
    redactedText: out,
  };
}

async function recordScanStats(totalMatches, categories) {
  try {
    const existing = (await vibex.storage.get(KV_STATS_KEY)) || {
      dryRunScans: 0,
      totalMatchesFound: 0,
      byCategory: {},
    };
    existing.dryRunScans = Number(existing.dryRunScans || 0) + 1;
    existing.totalMatchesFound = Number(existing.totalMatchesFound || 0) + totalMatches;
    existing.byCategory = existing.byCategory || {};
    for (const [k, v] of Object.entries(categories || {})) {
      existing.byCategory[k] = Number(existing.byCategory[k] || 0) + Number(v || 0);
    }
    existing.lastScanAt = new Date().toISOString();
    await vibex.storage.set(KV_STATS_KEY, existing);
  } catch {
    // Non-fatal
  }
}

async function appendToolLog(toolName, summary) {
  try {
    const list = (await vibex.storage.get(KV_TOOL_LOG_KEY)) || [];
    const next = [
      {
        id: String(Date.now()) + "-" + Math.random().toString(36).slice(2, 6),
        at: new Date().toISOString().slice(11, 19),
        toolName,
        summary,
      },
      ...(Array.isArray(list) ? list : []),
    ].slice(0, 20);
    await vibex.storage.set(KV_TOOL_LOG_KEY, next);
  } catch {
    // Non-fatal
  }
}

host.on("settings.changed", () => {
  cachedPolicy = null;
});

host.on("agent.tool.invoke", async (req) => {
  const callId = req && req.callId;
  const toolName = req && req.toolName;
  const args = (req && req.arguments) || {};
  try {
    if (toolName === "get_guard_policy") {
      const policy = await loadPolicy(true);
      const result = {
        filterId: "pii-secret-guard",
        wasmModule: "wasm/pii-guard.wasm",
        phases: ["request", "response"],
        failureMode: "fail_open",
        maxFuel: 1500000,
        mode: policy.mode,
        detectors: {
          apiKeys: policy.redactApiKeys,
          privateKeys: policy.redactPrivateKeys,
          phones: policy.redactPhones,
          emails: policy.redactEmails,
          customKeywordCount: policy.customKeywords.length,
        },
      };
      await appendToolLog(toolName, "mode=" + policy.mode);
      await vibex.agent.respondTool({ callId, ok: true, result });
      return;
    }

    if (toolName === "scan_text") {
      const policy = await loadPolicy(false);
      const outcome = scanAndRedactText(args.text || "", policy);
      await recordScanStats(outcome.totalMatches, outcome.categories);
      await appendToolLog(
        toolName,
        outcome.action + " (" + outcome.totalMatches + " matches)",
      );
      await vibex.agent.respondTool({ callId, ok: true, result: outcome });
      return;
    }

    await vibex.agent.respondTool({
      callId,
      ok: false,
      error: "Unknown tool: " + String(toolName),
    });
  } catch (err) {
    await vibex.agent.respondTool({
      callId,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

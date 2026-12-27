import { host, vibex } from "@vibex-ai/api";
import { mount, signal, computed, View, Text, Scroll, Button, Input } from "@vibex-ai/ui";
import { cond, each } from "nsh:rt";

// Official Vibex PII & Secret Guard — Native GPUI Right Rail Panel.

const KV_STATS_KEY = "pii_guard:stats:v1";
const KV_TOOL_LOG_KEY = "pii_guard:tool_log:v1";

const STRINGS = {
  en: {
    title: "PII & Secret Guard",
    badgeRedact: "Wasm · Redact",
    badgeBlock: "Wasm · Block 403",
    tabPolicy: "Policy",
    tabSandbox: "Dry-Run Tester",
    tabTools: "Activity",
    refresh: "Refresh",
    engineTitle: "Model Gateway WebAssembly 1.0 Filter",
    engineDesc: "Runs locally inside Vibex's deterministic fuel-metered Rust Wasm sandbox across OpenAI, Anthropic, and Gemini traffic before bytes leave your machine.",
    detectorsTitle: "Active Detectors",
    detApiKeys: "API Keys (OpenAI / Anthropic / GitHub / AWS / Slack)",
    detPrivateKeys: "PEM Private Key Blocks",
    detPhones: "Mobile Phone Numbers",
    detEmails: "Email Addresses",
    detCustom: "Custom Confidential Keywords",
    enabled: "ON",
    disabled: "OFF",
    sandboxPlaceholder: "Paste sample text with a fake sk-proj-..., ghp_..., AKIA..., phone, or email…",
    runScan: "Test Filter",
    insertSample: "Load Sample",
    resultTitle: "Dry-Run Result",
    noMatches: "Clean — Wasm fast-path returns Allow (0 allocations).",
    matchedSummary: "{action} · {n} sensitive span(s) detected",
    recentCalls: "Recent Tool & Scan Activity",
    noCallsYet: "Run a dry-run scan or ask any Agent to call get_guard_policy / scan_text.",
    statusPill: "Guard · {mode}",
  },
  "zh-CN": {
    title: "敏感信息脱敏守卫",
    badgeRedact: "Wasm · 自动脱敏",
    badgeBlock: "Wasm · 403 拦截",
    tabPolicy: "网关策略",
    tabSandbox: "脱敏测试台",
    tabTools: "审计记录",
    refresh: "刷新",
    engineTitle: "Model Gateway WebAssembly 1.0 过滤器",
    engineDesc: "运行于 Vibex 本地确定性 Fuel 计费纯 Rust Wasm 沙箱中，跨 Claude / Codex / Gemini 所有协议在请求发出与响应返回阶段毫秒级执行。",
    detectorsTitle: "当前启用的检测规则",
    detApiKeys: "API Key 与云令牌（OpenAI / Anthropic / GitHub / AWS / Slack）",
    detPrivateKeys: "PEM 私钥块",
    detPhones: "11 位手机号",
    detEmails: "电子邮箱地址",
    detCustom: "企业自定义机密词",
    enabled: "已开启",
    disabled: "已关闭",
    sandboxPlaceholder: "粘贴包含测试密钥（如 sk-proj-...、ghp_...、AKIA...、手机号或邮箱）的文本…",
    runScan: "测试脱敏/拦截",
    insertSample: "填入示例",
    resultTitle: "演练结果",
    noMatches: "未命中敏感信息 — Wasm 快速路径直接 Allow 放行。",
    matchedSummary: "处置动作：{action} · 共检测到 {n} 处敏感片段",
    recentCalls: "近期扫描与工具调用记录",
    noCallsYet: "在测试台运行一次扫描，或让任意 Agent 调用 scan_text / get_guard_policy。",
    statusPill: "脱敏守卫 · {mode}",
  },
};

const activeLocale = signal("en");
const activeTab = signal("policy");
const mode = signal("redact");
const redactApiKeys = signal(true);
const redactPrivateKeys = signal(true);
const redactPhones = signal(true);
const redactEmails = signal(true);
const customKeywords = signal([]);
const showStatusBadge = signal(true);

const sampleInput = signal("");
const lastResult = signal(null);
const stats = signal({ dryRunScans: 0, totalMatchesFound: 0, byCategory: {} });
const toolLog = signal([]);

function resolveLocaleKey(raw) {
  const s = String(raw || "en").trim().toLowerCase();
  return s.startsWith("zh") ? "zh-CN" : "en";
}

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

const currentPolicy = computed(() => ({
  mode: mode(),
  redactApiKeys: redactApiKeys(),
  redactPrivateKeys: redactPrivateKeys(),
  redactPhones: redactPhones(),
  redactEmails: redactEmails(),
  customKeywords: customKeywords(),
}));

function scanAndRedactText(input, policy) {
  let out = String(input || "");
  const counts = {};
  function add(cat, n) {
    if (n > 0) counts[cat] = (counts[cat] || 0) + n;
  }
  function sub(regex, label, cat) {
    let hits = 0;
    out = out.replace(regex, () => {
      hits += 1;
      return label;
    });
    add(cat, hits);
  }
  for (const kw of policy.customKeywords || []) {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    sub(new RegExp(escaped, "g"), "[REDACTED:CUSTOM]", "custom");
  }
  if (policy.redactPrivateKeys) {
    sub(
      /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)/g,
      "[REDACTED:PRIVATE_KEY]",
      "private_key",
    );
  }
  if (policy.redactApiKeys) {
    sub(/\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{16,}/g, "[REDACTED:API_KEY]", "api_key");
    sub(
      /\b(?:github_pat_|ghp_|gho_|ghu_|ghs_|ghr_)[A-Za-z0-9_]{16,}/g,
      "[REDACTED:GITHUB_TOKEN]",
      "github_token",
    );
    sub(/\bAKIA[A-Z0-9]{16}\b/g, "[REDACTED:AWS_KEY]", "aws_key");
    sub(/\bxox[bpar]-[A-Za-z0-9-]{12,}/g, "[REDACTED:SLACK_TOKEN]", "slack_token");
  }
  if (policy.redactPhones) {
    sub(/(?<!\d)1[3-9]\d{9}(?!\d)/g, "[REDACTED:PHONE]", "phone");
  }
  if (policy.redactEmails) {
    sub(/[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[REDACTED:EMAIL]", "email");
  }
  const totalMatches = Object.values(counts).reduce((a, b) => a + b, 0);
  return {
    action: totalMatches === 0 ? "allow" : policy.mode === "block" ? "block" : "mutate",
    totalMatches,
    categories: counts,
    redactedText: out,
  };
}

async function appendLog(toolName, summary) {
  const next = [
    {
      id: String(Date.now()) + "-" + Math.random().toString(36).slice(2, 6),
      at: new Date().toISOString().slice(11, 19),
      toolName,
      summary,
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

async function runDryRunScan() {
  const res = scanAndRedactText(sampleInput(), currentPolicy());
  lastResult.set(res);
  const prev = stats();
  const nextStats = {
    dryRunScans: Number(prev.dryRunScans || 0) + 1,
    totalMatchesFound: Number(prev.totalMatchesFound || 0) + res.totalMatches,
    byCategory: { ...(prev.byCategory || {}) },
    lastScanAt: new Date().toISOString(),
  };
  for (const [k, v] of Object.entries(res.categories)) {
    nextStats.byCategory[k] = Number(nextStats.byCategory[k] || 0) + Number(v || 0);
  }
  stats.set(nextStats);
  vibex.storage.set(KV_STATS_KEY, nextStats).catch(() => {});
  await appendLog("dry_run_scan", res.action + " (" + res.totalMatches + " matches)");
}

async function syncStatusBadge() {
  if (!showStatusBadge()) {
    await vibex.ui.setStatusBadge({ text: "", tooltip: "" }).catch(() => {});
    return;
  }
  const modeLabel = mode() === "block" ? "Block" : "Redact";
  await vibex.ui
    .setStatusBadge({
      text: t("statusPill", { mode: modeLabel }),
      tooltip: t("engineTitle"),
    })
    .catch(() => {});
}

async function loadState() {
  const [locRes, setRes, statsRes, logRes] = await Promise.allSettled([
    vibex.app.locale(),
    vibex.app.settings(),
    vibex.storage.get(KV_STATS_KEY),
    vibex.storage.get(KV_TOOL_LOG_KEY),
  ]);
  if (locRes.status === "fulfilled" && locRes.value) {
    activeLocale.set(resolveLocaleKey(locRes.value.locale || locRes.value.bcp47));
  }
  if (setRes.status === "fulfilled" && setRes.value && setRes.value.values) {
    const v = setRes.value.values;
    mode.set(v.mode === "block" ? "block" : "redact");
    redactApiKeys.set(v.redactApiKeys !== false);
    redactPrivateKeys.set(v.redactPrivateKeys !== false);
    redactPhones.set(v.redactPhones !== false);
    redactEmails.set(v.redactEmails !== false);
    customKeywords.set(parseCustomKeywords(v.customKeywords));
    showStatusBadge.set(v.showStatusBadge !== false);
  }
  if (statsRes.status === "fulfilled" && statsRes.value && typeof statsRes.value === "object") {
    stats.set(statsRes.value);
  }
  if (logRes.status === "fulfilled" && Array.isArray(logRes.value)) {
    toolLog.set(logRes.value);
  }
  syncStatusBadge().catch(() => {});
}

host.on("agent.tool.invoke", async (req) => {
  const callId = req && req.callId;
  const toolName = req && req.toolName;
  const args = (req && req.arguments) || {};
  try {
    if (toolName === "get_guard_policy") {
      const p = currentPolicy();
      const result = {
        filterId: "pii-secret-guard",
        wasmModule: "wasm/pii-guard.wasm",
        phases: ["request", "response"],
        failureMode: "fail_open",
        maxFuel: 1500000,
        mode: p.mode,
        detectors: {
          apiKeys: p.redactApiKeys,
          privateKeys: p.redactPrivateKeys,
          phones: p.redactPhones,
          emails: p.redactEmails,
          customKeywordCount: p.customKeywords.length,
        },
      };
      await appendLog(toolName, "mode=" + p.mode);
      await vibex.agent.respondTool({ callId, ok: true, result });
      return;
    }
    if (toolName === "scan_text") {
      const res = scanAndRedactText(args.text || "", currentPolicy());
      await appendLog(toolName, res.action + " (" + res.totalMatches + " matches)");
      await vibex.agent.respondTool({ callId, ok: true, result: res });
      return;
    }
    await vibex.agent.respondTool({ callId, ok: false, error: "Unknown tool: " + String(toolName) });
  } catch (err) {
    await vibex.agent.respondTool({
      callId,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

host.on("command.invoked", (payload) => {
  if (payload && payload.commandId === "pii-guard.scan-workspace") {
    activeTab.set("sandbox");
  }
});

host.on("settings.changed", () => {
  loadState().catch(() => {});
});

host.on("locale.changed", (payload) => {
  const raw = typeof payload === "string" ? payload : payload?.locale || payload?.bcp47;
  if (raw) activeLocale.set(resolveLocaleKey(raw));
});

function detectorRow(labelKey, enabledFn, extraFn) {
  return View({
    class: "px-2.5 py-2 rounded-lg bg-card border border-border flex-row items-center justify-between gap-2",
    children: [
      Text({
        class: "text-xs text-foreground flex-1",
        children: () => t(labelKey) + (extraFn ? extraFn() : ""),
      }),
      Text({
        get class() {
          return enabledFn()
            ? "text-[11px] font-semibold text-primary"
            : "text-[11px] text-muted-foreground";
        },
        children: () => (enabledFn() ? t("enabled") : t("disabled")),
      }),
    ],
  });
}

function renderPolicyTab() {
  return Scroll({
    class: "flex-1",
    children: View({
      class: "flex-col gap-2.5",
      children: [
        View({
          class: "p-3 rounded-xl bg-card border border-border flex-col gap-1.5",
          children: [
            Text({
              class: "text-xs font-semibold text-foreground",
              children: () => t("engineTitle"),
            }),
            Text({
              class: "text-[11px] text-muted-foreground",
              children: () => t("engineDesc"),
            }),
            Text({
              class: "text-[11px] text-muted-foreground",
              children: () =>
                "wasm/pii-guard.wasm · phases: request, response · fuel cap: 1,500,000",
            }),
          ],
        }),
        Text({
          class: "text-xs font-semibold text-foreground",
          children: () => t("detectorsTitle"),
        }),
        detectorRow("detApiKeys", () => redactApiKeys()),
        detectorRow("detPrivateKeys", () => redactPrivateKeys()),
        detectorRow("detPhones", () => redactPhones()),
        detectorRow("detEmails", () => redactEmails()),
        detectorRow(
          "detCustom",
          () => customKeywords().length > 0,
          () => " (" + customKeywords().length + ")",
        ),
      ],
    }),
  });
}

function renderSandboxTab() {
  return Scroll({
    class: "flex-1",
    children: View({
      class: "flex-col gap-2.5",
      children: [
        Input({
          class: "w-full px-2.5 py-2 rounded-lg bg-card border border-border text-xs text-foreground",
          placeholder: () => t("sandboxPlaceholder"),
          value: () => sampleInput(),
          onChange: (ev) => sampleInput.set(inputText(ev)),
        }),
        View({
          class: "flex-row items-center gap-2",
          children: [
            Button({
              class: "h-8 px-3 rounded-lg bg-primary items-center justify-center",
              onPress: () => runDryRunScan(),
              children: Text({
                class: "text-xs font-semibold text-primary-foreground",
                children: () => t("runScan"),
              }),
            }),
            Button({
              class: "h-8 px-3 rounded-lg bg-secondary items-center justify-center",
              onPress: () => {
                sampleInput.set(
                  "Deploy key sk-proj-99887766554433221100aabbccdd, gh ghp_0123456789abcdef01234567, aws AKIAIOSFODNN7EXAMPLE, phone 13800138000, mail ops@company.com",
                );
                runDryRunScan().catch(() => {});
              },
              children: Text({
                class: "text-xs font-medium text-secondary-foreground",
                children: () => t("insertSample"),
              }),
            }),
          ],
        }),
        cond(
          () => Boolean(lastResult()),
          () =>
            View({
              class: "p-3 rounded-xl bg-card border border-border flex-col gap-1.5",
              children: [
                Text({
                  class: "text-xs font-semibold text-foreground",
                  children: () => {
                    const r = lastResult();
                    if (!r || r.totalMatches === 0) return t("noMatches");
                    return t("matchedSummary", { action: r.action.toUpperCase(), n: r.totalMatches });
                  },
                }),
                Text({
                  class: "text-[11px] text-muted-foreground",
                  children: () => (lastResult() ? lastResult().redactedText : ""),
                }),
              ],
            }),
          () => null,
        ),
      ],
    }),
  });
}

function renderActivityTab() {
  return Scroll({
    class: "flex-1",
    children: View({
      class: "flex-col gap-2",
      children: [
        Text({
          class: "text-xs font-semibold text-foreground",
          children: () => t("recentCalls"),
        }),
        cond(
          () => toolLog().length > 0,
          () =>
            View({
              class: "flex-col gap-1.5",
              children: each(
                toolLog,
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
          () =>
            Text({
              class: "text-xs text-muted-foreground",
              children: () => t("noCallsYet"),
            }),
        ),
      ],
    }),
  });
}

function App() {
  const tabs = [
    { id: "policy", label: () => t("tabPolicy") },
    { id: "sandbox", label: () => t("tabSandbox") },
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
                children: () => t("title"),
              }),
              Text({
                class: "text-[11px] font-medium text-primary",
                children: () => (mode() === "block" ? t("badgeBlock") : t("badgeRedact")),
              }),
            ],
          }),
          Button({
            class: "h-7 px-2 rounded-lg bg-muted items-center justify-center",
            onPress: () => loadState(),
            children: Text({
              class: "text-[11px] font-medium text-foreground",
              children: () => t("refresh"),
            }),
          }),
        ],
      }),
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
        () => activeTab() === "policy",
        () => renderPolicyTab(),
        () =>
          cond(
            () => activeTab() === "sandbox",
            () => renderSandboxTab(),
            () => renderActivityTab(),
          ),
      ),
    ],
  });
}

mount(() => App());
loadState().catch(() => {});

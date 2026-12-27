import { host, vibex } from "@vibex-ai/api";
import { mount, signal, computed, View, Text, Scroll, Button, Input, TextView } from "@vibex-ai/ui";
import { cond, each } from "nsh:rt";

// Official Vibex Sentry Connector v0.1.0 — Status Bar Popover Surface

const KV_SUMMARY_KEY = "sentry:ui_summary:v1";
const KV_POLL_STATE_KEY = "sentry:poll_state:v1";
const KV_WEBHOOK_ALERTS_KEY = "sentry:webhook_alerts:v1";

const STRINGS = {
  en: {
    title: "Sentry Connector",
    connected: "Connected",
    setup: "Setup Required",
    unresolved: "Unresolved Issues",
    alerts: "Webhook Alerts",
    lastPoll: "Last Poll",
    never: "Not polled yet",
    openPanel: "Open Sentry Panel",
    refresh: "Refresh",
  },
  "zh-CN": {
    title: "Sentry 错误监控",
    connected: "已连接",
    setup: "待配置",
    unresolved: "未解决异常",
    alerts: "Webhook 告警",
    lastPoll: "上次轮询",
    never: "尚未轮询",
    openPanel: "打开 Sentry 面板",
    refresh: "刷新",
  },
  "zh-TW": {
    title: "Sentry 錯誤監控",
    connected: "已連線",
    setup: "待設定",
    unresolved: "未解決異常",
    alerts: "Webhook 告警",
    lastPoll: "上次輪詢",
    never: "尚未輪詢",
    openPanel: "開啟 Sentry 面板",
    refresh: "重新整理",
  },
  ja: {
    title: "Sentry コネクタ",
    connected: "接続済み",
    setup: "未設定",
    unresolved: "未解決 Issue",
    alerts: "Webhook 通知",
    lastPoll: "最終ポーリング",
    never: "未実行",
    openPanel: "Sentry パネルを開く",
    refresh: "更新",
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

const activeLocale = signal("en");
const isDarkTheme = signal(true);
const hasAuthToken = signal(false);
const targetLabel = signal("https://sentry.io");
const unresolvedCount = signal(0);
const alertCount = signal(0);
const lastPollAt = signal("");

function t(key) {
  const table = STRINGS[activeLocale()] || STRINGS.en;
  return table[key] || STRINGS.en[key] || key;
}

const statusText = computed(() => (hasAuthToken() ? t("connected") : t("setup")));

async function hydrate() {
  const [locRes, themeRes, secRes, settingsRes, summaryRes, pollRes, alertsRes] =
    await Promise.allSettled([
      vibex.app.locale(),
      vibex.theme.current(),
      vibex.secrets.has("authToken"),
      vibex.app.settings(),
      vibex.storage.get(KV_SUMMARY_KEY),
      vibex.storage.get(KV_POLL_STATE_KEY),
      vibex.storage.get(KV_WEBHOOK_ALERTS_KEY),
    ]);

  if (locRes.status === "fulfilled" && locRes.value) {
    const raw = locRes.value.locale || locRes.value.bcp47;
    if (raw) activeLocale.set(resolveLocaleKey(raw));
  }
  if (themeRes.status === "fulfilled" && themeRes.value && typeof themeRes.value.isDark === "boolean") {
    isDarkTheme.set(themeRes.value.isDark);
  }
  if (secRes.status === "fulfilled" && secRes.value) {
    hasAuthToken.set(Boolean(secRes.value.configured || secRes.value.has));
  }
  if (settingsRes.status === "fulfilled" && settingsRes.value && settingsRes.value.values) {
    const vals = settingsRes.value.values;
    const org = String(vals.organization || "").trim();
    const proj = String(vals.project || "").trim();
    const url = String(vals.baseUrl || "https://sentry.io").trim();
    targetLabel.set(org ? (proj ? org + "/" + proj : org) : url);
  }
  if (summaryRes.status === "fulfilled" && summaryRes.value && typeof summaryRes.value === "object") {
    unresolvedCount.set(Number(summaryRes.value.unresolvedCount || 0));
  }
  if (pollRes.status === "fulfilled" && pollRes.value && pollRes.value.lastPollAt) {
    lastPollAt.set(String(pollRes.value.lastPollAt).slice(0, 19).replace("T", " "));
  }
  if (alertsRes.status === "fulfilled" && Array.isArray(alertsRes.value)) {
    alertCount.set(alertsRes.value.length);
  }
}

host.on("theme.changed", (payload) => {
  if (payload && typeof payload.isDark === "boolean") isDarkTheme.set(payload.isDark);
});

host.on("locale.changed", (payload) => {
  const raw = typeof payload === "string" ? payload : payload && (payload.locale || payload.bcp47);
  if (raw) activeLocale.set(resolveLocaleKey(raw));
});

host.on("settings.changed", () => {
  hydrate().catch(() => {});
});

host.on("visibility", (state) => {
  if (state !== "hidden") hydrate().catch(() => {});
});

function App() {
  return View({
    class: "size-full p-3 bg-background flex-col gap-2.5",
    children: [
      View({
        class: "flex-row items-center justify-between gap-2",
        children: [
          Text({
            class: "text-sm font-semibold text-foreground",
            children: () => t("title"),
          }),
          View({
            class: "px-2 py-0.5 rounded-full",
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
              children: () => statusText(),
            }),
          }),
        ],
      }),
      View({
        class: "p-2.5 rounded-xl bg-card border border-border flex-col gap-1",
        children: [
          Text({
            class: "text-xs font-medium text-foreground",
            children: () => targetLabel(),
          }),
          Text({
            class: "text-[11px] text-muted-foreground",
            children: () =>
              t("unresolved") + ": " + unresolvedCount() + " · " + t("alerts") + ": " + alertCount(),
          }),
          Text({
            class: "text-[11px] text-muted-foreground",
            children: () => t("lastPoll") + ": " + (lastPollAt() || t("never")),
          }),
        ],
      }),
      View({
        class: "flex-row items-center gap-2",
        children: [
          Button({
            class: "h-8 px-3 rounded-lg bg-primary items-center justify-center",
            onPress: () => vibex.ui.openSlot({ viewId: "sentry-issues" }),
            children: Text({
              class: "text-xs font-semibold text-primary-foreground",
              children: () => t("openPanel"),
            }),
          }),
          Button({
            class: "h-8 px-2.5 rounded-lg bg-secondary items-center justify-center",
            onPress: () => hydrate(),
            children: Text({
              class: "text-xs font-medium text-secondary-foreground",
              children: () => t("refresh"),
            }),
          }),
        ],
      }),
    ],
  });
}

mount(() => App());
hydrate().catch(() => {});

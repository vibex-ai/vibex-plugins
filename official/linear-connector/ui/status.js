import { host, vibex } from "@vibex-ai/api";
import { mount, signal, computed, View, Text, Scroll, Button, Input, TextView } from "@vibex-ai/ui";
import { cond, each } from "nsh:rt";

// Official Vibex Linear Connector v0.1.0 — Status Bar Popover Surface

const KV_SUMMARY_KEY = "linear:ui_summary:v1";
const KV_WEBHOOK_EVENTS_KEY = "linear:webhook_events:v1";

const STRINGS = {
  en: {
    title: "Linear Connector",
    oauth: "OAuth",
    apiKey: "API Key",
    setup: "Setup Required",
    team: "Team",
    allTeams: "All Teams",
    issues: "Loaded Issues",
    webhooks: "Webhook Events",
    openPanel: "Open Linear Panel",
    refresh: "Refresh",
  },
  "zh-CN": {
    title: "Linear 工单连接器",
    oauth: "OAuth 已授权",
    apiKey: "API Key",
    setup: "待配置",
    team: "团队",
    allTeams: "全部团队",
    issues: "已加载工单",
    webhooks: "Webhook 事件",
    openPanel: "打开 Linear 面板",
    refresh: "刷新",
  },
  "zh-TW": {
    title: "Linear 工單連接器",
    oauth: "OAuth 已授權",
    apiKey: "API Key",
    setup: "待設定",
    team: "團隊",
    allTeams: "全部團隊",
    issues: "已載入工單",
    webhooks: "Webhook 事件",
    openPanel: "開啟 Linear 面板",
    refresh: "重新整理",
  },
  ja: {
    title: "Linear コネクタ",
    oauth: "OAuth 連携",
    apiKey: "API キー",
    setup: "未設定",
    team: "チーム",
    allTeams: "全チーム",
    issues: "読み込み Issue",
    webhooks: "Webhook イベント",
    openPanel: "Linear パネルを開く",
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
const oauthConnected = signal(false);
const hasApiKey = signal(false);
const defaultTeamKey = signal("");
const issueCount = signal(0);
const webhookCount = signal(0);

function t(key) {
  const table = STRINGS[activeLocale()] || STRINGS.en;
  return table[key] || STRINGS.en[key] || key;
}

const isConnected = computed(() => oauthConnected() || hasApiKey());
const statusText = computed(() =>
  oauthConnected() ? t("oauth") : hasApiKey() ? t("apiKey") : t("setup"),
);

async function hydrate() {
  const [locRes, themeRes, oauthRes, secRes, settingsRes, summaryRes, whRes] =
    await Promise.allSettled([
      vibex.app.locale(),
      vibex.theme.current(),
      vibex.auth.status(),
      vibex.secrets.has("apiKey"),
      vibex.app.settings(),
      vibex.storage.get(KV_SUMMARY_KEY),
      vibex.storage.get(KV_WEBHOOK_EVENTS_KEY),
    ]);

  if (locRes.status === "fulfilled" && locRes.value) {
    const raw = locRes.value.locale || locRes.value.bcp47;
    if (raw) activeLocale.set(resolveLocaleKey(raw));
  }
  if (themeRes.status === "fulfilled" && themeRes.value && typeof themeRes.value.isDark === "boolean") {
    isDarkTheme.set(themeRes.value.isDark);
  }
  if (oauthRes.status === "fulfilled" && oauthRes.value) {
    oauthConnected.set(Boolean(oauthRes.value.connected));
  }
  if (secRes.status === "fulfilled" && secRes.value) {
    hasApiKey.set(Boolean(secRes.value.configured || secRes.value.has));
  }
  if (settingsRes.status === "fulfilled" && settingsRes.value && settingsRes.value.values) {
    defaultTeamKey.set(String(settingsRes.value.values.defaultTeamKey || "").trim().toUpperCase());
  }
  if (summaryRes.status === "fulfilled" && summaryRes.value && typeof summaryRes.value === "object") {
    issueCount.set(Number(summaryRes.value.issueCount || 0));
  }
  if (whRes.status === "fulfilled" && Array.isArray(whRes.value)) {
    webhookCount.set(whRes.value.length);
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
            children: () => t("team") + ": " + (defaultTeamKey() || t("allTeams")),
          }),
          Text({
            class: "text-[11px] text-muted-foreground",
            children: () => t("issues") + ": " + issueCount() + " · " + t("webhooks") + ": " + webhookCount(),
          }),
        ],
      }),
      View({
        class: "flex-row items-center gap-2",
        children: [
          Button({
            class: "h-8 px-3 rounded-lg bg-primary items-center justify-center",
            onPress: () => vibex.ui.openSlot({ viewId: "linear-issues" }),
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

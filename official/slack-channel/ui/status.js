import { host, vibex } from "@vibex-ai/api";
import { mount, signal, computed, View, Text, Button } from "@vibex-ai/ui";
import { cond } from "nsh:rt";

// Official Vibex Slack IM Channel — Status Bar Surface
// Displays live Slack Bot connection health in the Vibex workbench footer
// and opens the right-rail Slack Console on demand.

const KV_PROBE_KEY = "slack:probe:v1";

const STRINGS = {
  en: {
    title: "Slack IM Channel",
    connected: "Connected",
    setup: "Setup Required",
    openConsole: "Open Slack Console",
    testBot: "Test Bot",
    botLabel: "Bot",
    workspaceLabel: "Workspace",
    badgeSetup: "Slack · Setup",
    badgeReady: "Slack",
  },
  "zh-CN": {
    title: "Slack IM 频道",
    connected: "已连接",
    setup: "待配置",
    openConsole: "打开 Slack 控制台",
    testBot: "测试连接",
    botLabel: "机器人",
    workspaceLabel: "工作区",
    badgeSetup: "Slack · 待配置",
    badgeReady: "Slack",
  },
  "zh-TW": {
    title: "Slack IM 頻道",
    connected: "已連線",
    setup: "待設定",
    openConsole: "開啟 Slack 控制台",
    testBot: "測試連線",
    botLabel: "機器人",
    workspaceLabel: "工作區",
    badgeSetup: "Slack · 待設定",
    badgeReady: "Slack",
  },
  ja: {
    title: "Slack IM チャンネル",
    connected: "接続済み",
    setup: "未設定",
    openConsole: "Slack コンソールを開く",
    testBot: "接続テスト",
    botLabel: "Bot",
    workspaceLabel: "ワークスペース",
    badgeSetup: "Slack · 未設定",
    badgeReady: "Slack",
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
const hasBotToken = signal(false);
const showStatusBadge = signal(true);
const probeInfo = signal(null);
const isBusy = signal(false);

let lastBadgeSent = null;

function t(key) {
  const table = STRINGS[activeLocale()] || STRINGS.en;
  return table[key] || STRINGS.en[key] || key;
}

const isConnected = computed(() => Boolean(hasBotToken() && probeInfo() && probeInfo().ok));

async function syncBadge() {
  let text = "";
  let tooltip = "";
  if (showStatusBadge()) {
    if (!hasBotToken()) {
      text = t("badgeSetup");
      tooltip = "Configure Slack Bot Token in Plugin Settings";
    } else if (probeInfo() && probeInfo().ok) {
      text = t("badgeReady") + " · " + probeInfo().botName;
      tooltip = "Slack Bot connected to " + (probeInfo().accountLabel || "workspace");
    } else {
      text = t("badgeReady");
      tooltip = "Slack Bot Token configured";
    }
  }
  if (text === lastBadgeSent) return;
  lastBadgeSent = text;
  try {
    await vibex.ui.setStatusBadge({ text, tooltip });
  } catch {
    // Non-fatal
  }
}

async function refreshStatus() {
  const [locRes, themeRes, settingsRes, botRes, probeRes] = await Promise.allSettled([
    vibex.app.locale(),
    vibex.theme.current(),
    vibex.app.settings(),
    vibex.secrets.has("botToken"),
    vibex.storage.get(KV_PROBE_KEY),
  ]);
  if (locRes.status === "fulfilled" && locRes.value) {
    const raw = locRes.value.locale || locRes.value.bcp47 || locRes.value.language;
    if (raw) activeLocale.set(resolveLocaleKey(raw));
  }
  if (themeRes.status === "fulfilled" && themeRes.value && typeof themeRes.value.isDark === "boolean") {
    isDarkTheme.set(themeRes.value.isDark);
  }
  const values =
    settingsRes.status === "fulfilled" && settingsRes.value && settingsRes.value.values
      ? settingsRes.value.values
      : {};
  if (typeof values.showStatusBadge === "boolean") {
    showStatusBadge.set(values.showStatusBadge);
  }
  if (botRes.status === "fulfilled" && botRes.value) {
    hasBotToken.set(Boolean(botRes.value.configured || botRes.value.has));
  }
  if (probeRes.status === "fulfilled" && probeRes.value && typeof probeRes.value === "object") {
    probeInfo.set(probeRes.value);
  }
  await syncBadge();
}

async function probeBot() {
  if (!hasBotToken()) return;
  isBusy.set(true);
  try {
    const res = await vibex.http.request({
      method: "POST",
      url: "https://slack.com/api/auth.test",
      headers: {
        Authorization: "Bearer ${secret:botToken}",
        "Content-Type": "application/json",
      },
      body: {},
    });
    const data = res && res.json ? res.json : {};
    if (res && res.ok && data.ok) {
      const next = {
        ok: true,
        botName: String(data.user || data.bot_id || "slack-bot"),
        accountLabel: String(data.team || "Slack"),
        userId: String(data.user_id || ""),
        teamId: String(data.team_id || ""),
        probedAtMs: Date.now(),
      };
      probeInfo.set(next);
      await vibex.storage.set(KV_PROBE_KEY, next).catch(() => {});
      await vibex.ui.toast({
        title: t("title"),
        message: "@" + next.botName + " (" + next.accountLabel + ")",
        level: "success",
      });
    } else {
      await vibex.ui.toast({
        title: t("title"),
        message: String(data.error || "auth.test failed"),
        level: "error",
      });
    }
    await syncBadge();
  } catch (err) {
    await vibex.ui.toast({
      title: t("title"),
      message: err && err.message ? String(err.message) : String(err),
      level: "error",
    }).catch(() => {});
  } finally {
    isBusy.set(false);
  }
}

host.on("settings.changed", () => {
  refreshStatus().catch(() => {});
});

host.on("theme.changed", (payload) => {
  if (payload && typeof payload.isDark === "boolean") isDarkTheme.set(payload.isDark);
});

host.on("locale.changed", (payload) => {
  const raw = typeof payload === "string" ? payload : (payload && (payload.locale || payload.bcp47));
  if (raw) activeLocale.set(resolveLocaleKey(raw));
});

host.on("visibility", (state) => {
  if (state !== "hidden") refreshStatus().catch(() => {});
});

function App() {
  return View({
    class: "size-full p-3 bg-background flex-col gap-2.5",
    children: [
      View({
        class: "flex-row items-center justify-between gap-2",
        children: [
          Text({ class: "text-sm font-semibold text-foreground", children: () => t("title") }),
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
              children: () => (isConnected() ? t("connected") : t("setup")),
            }),
          }),
        ],
      }),

      cond(
        () => Boolean(probeInfo() && probeInfo().ok),
        () =>
          View({
            class: "p-2.5 rounded-xl bg-card border border-border flex-col gap-1",
            children: [
              Text({
                class: "text-xs font-medium text-foreground",
                children: () => t("botLabel") + ": @" + probeInfo().botName,
              }),
              Text({
                class: "text-[11px] text-muted-foreground",
                children: () => t("workspaceLabel") + ": " + (probeInfo().accountLabel || "Slack"),
              }),
            ],
          }),
        () => null,
      ),

      View({
        class: "flex-row items-center gap-2",
        children: [
          Button({
            class: "h-8 px-3 rounded-lg bg-primary items-center justify-center",
            onPress: () => vibex.ui.openSlot({ viewId: "slack-console" }),
            children: Text({
              class: "text-xs font-semibold text-primary-foreground",
              children: () => t("openConsole"),
            }),
          }),
          Button({
            class: "h-8 px-3 rounded-lg bg-secondary items-center justify-center",
            onPress: () => probeBot(),
            children: Text({
              class: "text-xs font-medium text-secondary-foreground",
              children: () => (isBusy() ? "…" : t("testBot")),
            }),
          }),
        ],
      }),
    ],
  });
}

mount(() => App());
refreshStatus().catch(() => {});

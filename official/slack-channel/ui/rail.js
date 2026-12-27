import { host, vibex } from "@vibex-ai/api";
import { mount, signal, computed, View, Text, Scroll, Button, Input, TextView } from "@vibex-ai/ui";
import { cond, each } from "nsh:rt";

// Official Vibex Slack IM Channel — Native GPUI Right-Rail Console
// Shows live Bot connection probe, channel & thread explorer, quick composer,
// "Send Thread to Agent", and IM Channel setup instructions.

const KV_PROBE_KEY = "slack:probe:v1";
const KV_POLL_CURSOR_KEY = "slack:poll_cursor:v1";
const KV_TOOL_LOG_KEY = "slack:tool_log:v1";

// ---------------------------------------------------------------------------
// Localization Table (en, zh-CN, zh-TW, ja) with live EN / 中文 toggle
// ---------------------------------------------------------------------------

const STRINGS = {
  en: {
    appTitle: "Slack Channel",
    statusConnected: "Bot Connected",
    statusReady: "Token Ready",
    statusSetup: "Setup Required",
    tabChannels: "Channels",
    tabBridge: "IM Bridge",
    tabTools: "Agent Tools",
    refreshBtn: "Refresh",
    testBotBtn: "Test Bot Connection",
    loadChannelsBtn: "Load Channels",
    backToChannelsBtn: "← Channels",
    backToChannelBtn: "← Channel",
    sendToAgentBtn: "Send Thread to Agent",
    sendMsgBtn: "Send",
    msgPlaceholder: "Write a message or reply in Slack (Markdown supported)…",
    setupTitle: "Connect Your Slack Bot",
    setupBody:
      "Credentials stay strictly in your OS Keychain and are injected by Vibex's Rust HTTP proxy for https://slack.com/api/*. Plaintext tokens never enter the JS sandbox.",
    setupStep1: "1. Save your Bot User OAuth Token (xoxb-...) and Signing Secret in Config Center → Plugins → Slack IM Channel → Settings.",
    setupStep2: "2. Click Test Bot Connection below to verify auth.test.",
    setupStep3: "3. Bind bidirectional chat in Settings → Connections → IM Channels → Plugin connector → Slack.",
    imSetupHeading: "Bidirectional IM Channel Setup",
    imSetupPath: "Settings → Connections → IM Channels → Plugin connector → Slack",
    imWebhookLabel: "Inbound Webhook Endpoint",
    imWebhookPath: "POST /webhooks/plugins/slack-channel/slack-events",
    imPollingNote:
      "Desktop users without a public webhook URL can enable the optional `poll-slack-mentions` schedule (120s interval) in Plugin Settings after setting `defaultChannelId`.",
    healthHeading: "Bot Connection Health",
    labelBot: "Bot Identity",
    labelTeam: "Workspace",
    labelBotToken: "Bot Token (botToken)",
    labelSigningSecret: "Signing Secret (signingSecret)",
    labelDefaultChannel: "Default Channel",
    configured: "Configured",
    notConfigured: "Not set",
    emptyChannels: "No channels loaded yet. Invite your Slack bot to channels and click Refresh.",
    emptyMessages: "No messages found in this channel or thread.",
    repliesLabel: "replies",
    openThreadBtn: "Thread",
    toolsHeading: "Slack Agent & IM Bridge Tools",
    toolsSub: "Exposed to all Vibex Agents and wired directly into ImChannelService via PluginImAdapter.",
    recentCallsHeading: "Recent Tool Invocations",
    noCallsYet: "Probe the bot, receive a webhook, or ask an Agent to read a Slack channel to see activity here.",
    toastSentAgent: "Sent Slack thread context to active Agent session",
    toastPosted: "Posted message to Slack",
    toastProbeOk: "Slack bot connected: ",
    errPrefix: "Slack error",
    badgeSetup: "Slack · Setup",
    badgeConnected: "Slack",
    langToggle: "中文",
  },
  "zh-CN": {
    appTitle: "Slack 频道",
    statusConnected: "机器人已连接",
    statusReady: "Token 已配置",
    statusSetup: "待配置",
    tabChannels: "频道消息",
    tabBridge: "IM 桥接",
    tabTools: "Agent 工具",
    refreshBtn: "刷新",
    testBotBtn: "测试 Bot 连接",
    loadChannelsBtn: "加载频道",
    backToChannelsBtn: "← 频道列表",
    backToChannelBtn: "← 返回频道",
    sendToAgentBtn: "发给 Agent",
    sendMsgBtn: "发送",
    msgPlaceholder: "输入要发送到 Slack 的消息或线程回复（支持 Markdown）…",
    setupTitle: "连接你的 Slack 机器人",
    setupBody:
      "密钥全程保存在系统密钥链中，仅由 Vibex Rust 宿主代理向 https://slack.com/api/* 注入请求头，明文令牌绝不进入插件沙箱。",
    setupStep1: "1. 前往 配置中心 → 插件 → Slack 双向 IM 频道连接器 → 配置，填写 Bot Token（xoxb-...）与 Signing Secret。",
    setupStep2: "2. 点击下方「测试 Bot 连接」通过 auth.test 验证身份。",
    setupStep3: "3. 前往 设置 → 连接 → IM 频道 → 插件连接器 → Slack 启用双向 IM 对话。",
    imSetupHeading: "双向 IM 频道绑定指引",
    imSetupPath: "设置 → 连接 → IM 频道 → 插件连接器 → Slack",
    imWebhookLabel: "入站 Webhook 地址",
    imWebhookPath: "POST /webhooks/plugins/slack-channel/slack-events",
    imPollingNote:
      "本地桌面端若无公网 Webhook 地址，可在填写 defaultChannelId 后于插件配置中开启可选轮询任务 `poll-slack-mentions`（120 秒周期）。",
    healthHeading: "机器人连接探活",
    labelBot: "机器人身份",
    labelTeam: "所属工作区",
    labelBotToken: "Bot 令牌（botToken）",
    labelSigningSecret: "Webhook 签名密钥（signingSecret）",
    labelDefaultChannel: "默认频道",
    configured: "已配置",
    notConfigured: "未设置",
    emptyChannels: "暂未加载到频道。请先将 Bot 邀请进目标频道后点击刷新。",
    emptyMessages: "当前频道或线程暂无消息。",
    repliesLabel: "条回复",
    openThreadBtn: "查看线程",
    toolsHeading: "Slack Agent 与 IM 桥接工具",
    toolsSub: "自动暴露给所有 Vibex Agent，并通过 PluginImAdapter 直连 ImChannelService。",
    recentCallsHeading: "近期工具调用记录",
    noCallsYet: "测试连接、收到 Webhook 或让 Agent 读取频道后，调用记录会实时出现在这里。",
    toastSentAgent: "已将 Slack 线程上下文发送到当前 Agent 会话",
    toastPosted: "已发送消息到 Slack",
    toastProbeOk: "Slack 机器人连接成功：",
    errPrefix: "Slack 错误",
    badgeSetup: "Slack · 待配置",
    badgeConnected: "Slack",
    langToggle: "EN",
  },
  "zh-TW": {
    appTitle: "Slack 頻道",
    statusConnected: "機器人已連線",
    statusReady: "Token 已設定",
    statusSetup: "待設定",
    tabChannels: "頻道訊息",
    tabBridge: "IM 橋接",
    tabTools: "Agent 工具",
    refreshBtn: "重新整理",
    testBotBtn: "測試 Bot 連線",
    loadChannelsBtn: "載入頻道",
    backToChannelsBtn: "← 頻道清單",
    backToChannelBtn: "← 返回頻道",
    sendToAgentBtn: "傳給 Agent",
    sendMsgBtn: "傳送",
    msgPlaceholder: "輸入要傳送到 Slack 的訊息…",
    setupTitle: "連線你的 Slack 機器人",
    setupBody: "金鑰全程保存在系統鑰匙圈中，僅由 Vibex Rust 宿主代理向 slack.com 注入標頭。",
    setupStep1: "1. 前往 設定中心 → 外掛 → Slack 雙向 IM 頻道連接器 → 設定，儲存 Bot Token 與 Signing Secret。",
    setupStep2: "2. 點擊「測試 Bot 連線」驗證 auth.test。",
    setupStep3: "3. 前往 設定 → 連線 → IM 頻道 → 外掛連接器 → Slack 啟用雙向對話。",
    imSetupHeading: "雙向 IM 頻道設定",
    imSetupPath: "設定 → 連線 → IM 頻道 → 外掛連接器 → Slack",
    imWebhookLabel: "入站 Webhook 端點",
    imWebhookPath: "POST /webhooks/plugins/slack-channel/slack-events",
    imPollingNote: "桌面端若無公網 Webhook，可設定 defaultChannelId 後啟用 poll-slack-mentions 輪詢備援。",
    healthHeading: "機器人連線健康度",
    labelBot: "機器人名稱",
    labelTeam: "工作區",
    labelBotToken: "Bot Token",
    labelSigningSecret: "Signing Secret",
    labelDefaultChannel: "預設頻道",
    configured: "已設定",
    notConfigured: "未設定",
    emptyChannels: "尚無頻道，請先將機器人加入頻道後重新整理。",
    emptyMessages: "目前尚無訊息。",
    repliesLabel: "則回覆",
    openThreadBtn: "討論串",
    toolsHeading: "Slack Agent 與 IM 橋接工具",
    toolsSub: "自動暴露給所有 Vibex Agent 並透過 PluginImAdapter 接入 ImChannelService。",
    recentCallsHeading: "近期工具呼叫紀錄",
    noCallsYet: "測試連線或讓 Agent 查詢 Slack 後會顯示於此。",
    toastSentAgent: "已將 Slack 討論串傳送至目前 Agent 會話",
    toastPosted: "已傳送訊息至 Slack",
    toastProbeOk: "Slack 機器人已連線：",
    errPrefix: "Slack 錯誤",
    badgeSetup: "Slack · 待設定",
    badgeConnected: "Slack",
    langToggle: "EN",
  },
  ja: {
    appTitle: "Slack チャンネル",
    statusConnected: "接続済み",
    statusReady: "トークン設定済み",
    statusSetup: "未設定",
    tabChannels: "チャンネル",
    tabBridge: "IM ブリッジ",
    tabTools: "Agent ツール",
    refreshBtn: "更新",
    testBotBtn: "Bot 接続テスト",
    loadChannelsBtn: "チャンネル読込",
    backToChannelsBtn: "← チャンネル一覧",
    backToChannelBtn: "← チャンネルへ",
    sendToAgentBtn: "スレッドを Agent へ送信",
    sendMsgBtn: "送信",
    msgPlaceholder: "Slack へ送信するメッセージを入力…",
    setupTitle: "Slack ボットを接続",
    setupBody: "トークンは OS キーチェーンのみに保存され、Vibex Rust ホストのみが slack.com に注入します。",
    setupStep1: "1. 設定センター → プラグイン → Slack 双方向 IM チャンネル → 設定で Bot Token と Signing Secret を保存。",
    setupStep2: "2. 下の「Bot 接続テスト」をクリックして auth.test を確認。",
    setupStep3: "3. 設定 → 接続 → IM チャンネル → プラグインコネクタ → Slack で双方向チャットを有効化。",
    imSetupHeading: "双方向 IM チャンネル設定",
    imSetupPath: "Settings → Connections → IM Channels → Plugin connector → Slack",
    imWebhookLabel: "インバウンド Webhook",
    imWebhookPath: "POST /webhooks/plugins/slack-channel/slack-events",
    imPollingNote: "公開 Webhook URL がないデスクトップ環境では poll-slack-mentions スケジュールを有効化できます。",
    healthHeading: "Bot 接続ヘルス",
    labelBot: "Bot ID",
    labelTeam: "ワークスペース",
    labelBotToken: "Bot Token",
    labelSigningSecret: "Signing Secret",
    labelDefaultChannel: "既定チャンネル",
    configured: "設定済み",
    notConfigured: "未設定",
    emptyChannels: "チャンネルが見つかりません。Bot を招待してから更新してください。",
    emptyMessages: "メッセージはありません。",
    repliesLabel: "件の返信",
    openThreadBtn: "スレッド",
    toolsHeading: "Slack Agent・IM ブリッジツール",
    toolsSub: "すべての Vibex Agent および ImChannelService から利用できます。",
    recentCallsHeading: "最近のツール呼び出し",
    noCallsYet: "接続テストまたは Agent の実行履歴がここに表示されます。",
    toastSentAgent: "Slack スレッドをアクティブな Agent に送信しました",
    toastPosted: "Slack にメッセージを送信しました",
    toastProbeOk: "Slack ボット接続成功: ",
    errPrefix: "Slack エラー",
    badgeSetup: "Slack · 未設定",
    badgeConnected: "Slack",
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
// Reactive Signals
// ---------------------------------------------------------------------------

const activeLocale = signal("en");
const isDarkTheme = signal(true);
const activeTab = signal("channels");

const hasBotToken = signal(false);
const hasSigningSecret = signal(false);
const defaultChannelId = signal("");
const showStatusBadge = signal(true);

const probeInfo = signal(null);
const channels = signal([]);
const selectedChannel = signal(null);
const activeThreadTs = signal("");
const messages = signal([]);
const composeDraft = signal("");
const toolLog = signal([]);

const isBusy = signal(false);
const statusError = signal("");

let lastBadgeSent = null;

function t(key) {
  const table = STRINGS[activeLocale()] || STRINGS.en;
  return table[key] || STRINGS.en[key] || key;
}

function inputText(ev) {
  return typeof ev === "string" ? ev : String((ev && ev.value) || "");
}

const isBotProbedOk = computed(() => Boolean(probeInfo() && probeInfo().ok));

// ---------------------------------------------------------------------------
// Slack Web API Helpers (Zero Plaintext Leak)
// ---------------------------------------------------------------------------

function markdownToSlackMrkdwn(markdown) {
  const raw = String(markdown || "").split("\r\n").join("\n");
  if (!raw.trim()) return "";
  const linkRe = new RegExp("\\[([^\\]]+)\\]\\((https?:\\/\\/[^)\\s]+)\\)", "g");
  return raw
    .replace(linkRe, "<$2|$1>")
    .replace(/\*\*([^*]+)\*\*/g, "*$1*")
    .replace(/~~([^~]+)~~/g, "~$1~");
}

function buildSlackActionBlocks(mrkdwnText, buttons) {
  if (!Array.isArray(buttons) || buttons.length === 0) return undefined;
  return [
    {
      type: "section",
      text: { type: "mrkdwn", text: String(mrkdwnText || " ").slice(0, 2900) },
    },
    {
      type: "actions",
      elements: buttons.slice(0, 5).map((btn, idx) => {
        const actionId = String((btn && (btn.actionId || btn.action_id)) || "vibex_action_" + idx).slice(0, 255);
        return {
          type: "button",
          action_id: actionId,
          text: { type: "plain_text", text: String((btn && btn.label) || "Action").slice(0, 75), emoji: true },
          value: actionId,
        };
      }),
    },
  ];
}

async function slackApi(method, endpoint, body, queryParams) {
  if (!hasBotToken()) {
    throw new Error("Configure botToken (xoxb-...) in Config Center -> Plugins -> Slack IM Channel -> Settings.");
  }
  let url = "https://slack.com/api/" + endpoint;
  if (queryParams && typeof queryParams === "object") {
    const pairs = [];
    for (const [k, v] of Object.entries(queryParams)) {
      if (v === undefined || v === null || v === "") continue;
      pairs.push(encodeURIComponent(k) + "=" + encodeURIComponent(String(v)));
    }
    if (pairs.length > 0) url += "?" + pairs.join("&");
  }
  const req = {
    method,
    url,
    headers: {
      Authorization: "Bearer ${secret:botToken}",
      Accept: "application/json",
    },
  };
  if (body !== undefined && body !== null) {
    req.headers["Content-Type"] = "application/json";
    req.body = body;
  }
  const res = await vibex.http.request(req);
  if (!res || !res.ok) {
    throw new Error("Slack HTTP " + (res ? res.status : "error"));
  }
  const data = res.json && typeof res.json === "object" ? res.json : {};
  if (data.ok === false) {
    throw new Error("Slack API: " + String(data.error || "unknown_error"));
  }
  return data;
}

async function pushStatusBadge() {
  let nextText = "";
  let tooltip = "";
  if (showStatusBadge()) {
    if (!hasBotToken()) {
      nextText = t("badgeSetup");
      tooltip = "Slack Bot Token not configured";
    } else if (probeInfo() && probeInfo().ok) {
      nextText = t("badgeConnected") + " · " + probeInfo().botName;
      tooltip = "Connected to " + (probeInfo().accountLabel || "Slack");
    } else {
      nextText = t("badgeConnected");
      tooltip = "Slack Bot Token configured";
    }
  }
  if (nextText === lastBadgeSent) return;
  lastBadgeSent = nextText;
  try {
    await vibex.ui.setStatusBadge({ text: nextText, tooltip });
  } catch {
    // Non-fatal
  }
}

async function refreshConfig() {
  const [settingsRes, botRes, sigRes, probeRes, logRes] = await Promise.allSettled([
    vibex.app.settings(),
    vibex.secrets.has("botToken"),
    vibex.secrets.has("signingSecret"),
    vibex.storage.get(KV_PROBE_KEY),
    vibex.storage.get(KV_TOOL_LOG_KEY),
  ]);
  const values =
    settingsRes.status === "fulfilled" && settingsRes.value && settingsRes.value.values
      ? settingsRes.value.values
      : {};
  defaultChannelId.set(String(values.defaultChannelId || "").trim());
  if (typeof values.showStatusBadge === "boolean") {
    showStatusBadge.set(values.showStatusBadge);
  }
  if (botRes.status === "fulfilled" && botRes.value) {
    hasBotToken.set(Boolean(botRes.value.configured || botRes.value.has));
  }
  if (sigRes.status === "fulfilled" && sigRes.value) {
    hasSigningSecret.set(Boolean(sigRes.value.configured || sigRes.value.has));
  }
  if (probeRes.status === "fulfilled" && probeRes.value && typeof probeRes.value === "object") {
    probeInfo.set(probeRes.value);
  }
  if (logRes.status === "fulfilled" && Array.isArray(logRes.value)) {
    toolLog.set(logRes.value);
  }
  pushStatusBadge().catch(() => {});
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
// Core Slack Operations (Shared by UI and agent.tool.invoke)
// ---------------------------------------------------------------------------

async function runProbe(showToast) {
  statusError.set("");
  isBusy.set(true);
  try {
    await refreshConfig();
    if (!hasBotToken()) {
      const fail = {
        ok: false,
        botName: null,
        accountLabel: null,
        message: "botToken is not configured.",
        warnings: ["Configure botToken in plugin Settings."],
      };
      probeInfo.set(fail);
      return fail;
    }
    const data = await slackApi("POST", "auth.test", {});
    const warnings = hasSigningSecret()
      ? []
      : ["signingSecret is not set (required for inbound Slack Events API webhooks)."];
    const result = {
      ok: true,
      botName: String(data.user || data.bot_id || "slack-bot"),
      accountLabel: String(data.team || data.url || "Slack"),
      userId: String(data.user_id || ""),
      teamId: String(data.team_id || ""),
      warnings,
      probedAtMs: Date.now(),
    };
    probeInfo.set(result);
    await vibex.storage.set(KV_PROBE_KEY, result).catch(() => {});
    pushStatusBadge().catch(() => {});
    if (showToast) {
      await vibex.ui.toast({
        title: t("appTitle"),
        message: t("toastProbeOk") + "@" + result.botName + " (" + result.accountLabel + ")",
        level: "success",
      });
    }
    return result;
  } catch (err) {
    const msg = err && err.message ? String(err.message) : String(err);
    statusError.set(msg);
    const fail = { ok: false, botName: null, accountLabel: null, message: msg, warnings: [msg] };
    probeInfo.set(fail);
    return fail;
  } finally {
    isBusy.set(false);
  }
}

async function loadChannelList() {
  statusError.set("");
  isBusy.set(true);
  try {
    const data = await slackApi("GET", "conversations.list", null, {
      types: "public_channel,private_channel",
      exclude_archived: "true",
      limit: 60,
    });
    const list = (Array.isArray(data.channels) ? data.channels : []).map((ch) => ({
      id: String(ch.id || ""),
      name: String(ch.name || ""),
      isPrivate: Boolean(ch.is_private),
      isMember: Boolean(ch.is_member),
      numMembers: typeof ch.num_members === "number" ? ch.num_members : 0,
      topic: String((ch.topic && ch.topic.value) || ""),
    }));
    channels.set(list);
    return { count: list.length, channels: list };
  } catch (err) {
    statusError.set(err && err.message ? String(err.message) : String(err));
    return { count: 0, channels: [] };
  } finally {
    isBusy.set(false);
  }
}

async function openChannelMessages(ch, threadTs) {
  if (!ch || !ch.id) return;
  statusError.set("");
  isBusy.set(true);
  selectedChannel.set(ch);
  activeThreadTs.set(threadTs || "");
  try {
    const endpoint = threadTs ? "conversations.replies" : "conversations.history";
    const params = threadTs
      ? { channel: ch.id, ts: threadTs, limit: 30 }
      : { channel: ch.id, limit: 25 };
    const data = await slackApi("GET", endpoint, null, params);
    const list = (Array.isArray(data.messages) ? data.messages : []).map((m) => ({
      ts: String(m.ts || ""),
      threadTs: String(m.thread_ts || ""),
      user: String(m.user || m.bot_id || "unknown"),
      isBot: Boolean(m.bot_id || m.subtype === "bot_message"),
      replyCount: typeof m.reply_count === "number" ? m.reply_count : 0,
      text: String(m.text || ""),
    }));
    messages.set(threadTs ? list : list.slice().reverse());
  } catch (err) {
    statusError.set(err && err.message ? String(err.message) : String(err));
  } finally {
    isBusy.set(false);
  }
}

async function submitQuickMessage() {
  const ch = selectedChannel();
  const content = composeDraft().trim();
  if (!ch || !content) return;
  statusError.set("");
  isBusy.set(true);
  try {
    const body = {
      channel: ch.id,
      text: markdownToSlackMrkdwn(content),
    };
    if (activeThreadTs()) body.thread_ts = activeThreadTs();
    await slackApi("POST", "chat.postMessage", body);
    composeDraft.set("");
    await vibex.ui.toast({
      title: t("appTitle"),
      message: t("toastPosted") + " (#" + ch.name + ")",
      level: "success",
    });
    await openChannelMessages(ch, activeThreadTs());
  } catch (err) {
    statusError.set(err && err.message ? String(err.message) : String(err));
  } finally {
    isBusy.set(false);
  }
}

async function sendThreadToAgent() {
  const ch = selectedChannel();
  const list = messages();
  if (!ch || list.length === 0) return;
  const header =
    "Slack Context: **#" +
    ch.name +
    "** (`" +
    ch.id +
    "`)" +
    (activeThreadTs() ? " · Thread `" + activeThreadTs() + "`" : "") +
    "\n\n";
  const transcript = list
    .slice(-25)
    .map((m) => "- **" + m.user + "** (`" + m.ts + "`): " + m.text)
    .join("\n");
  try {
    await vibex.agent.sendMessage({ text: (header + transcript).slice(0, 7500) });
    await vibex.ui.toast({
      title: t("appTitle"),
      message: t("toastSentAgent"),
      level: "success",
    });
  } catch (err) {
    statusError.set(err && err.message ? String(err.message) : String(err));
  }
}

async function handleOutboundTool(args) {
  const env = args && typeof args === "object" ? args : {};
  const payload = env.payload && typeof env.payload === "object" ? env.payload : env;
  const action = String(env.action || payload.action || "send_text").trim();
  const chatId = String(payload.chatId || env.chatId || defaultChannelId() || "").trim();
  const threadKey = String(payload.threadKey || env.threadKey || "").trim();
  const textRaw = payload.text !== undefined ? payload.text : env.text;
  const markdownRaw = payload.markdown !== undefined ? payload.markdown : env.markdown;
  const messageId = String(payload.messageId || env.messageId || "").trim();
  const buttons = Array.isArray(payload.buttons) ? payload.buttons : Array.isArray(env.buttons) ? env.buttons : [];
  const callbackQueryId = String(payload.callbackQueryId || env.callbackQueryId || "").trim();
  const title = String(payload.title || env.title || "").trim();

  if (action === "answer_callback") return { ok: true, callbackQueryId };
  if (!chatId) throw new Error("chatId is required.");
  if (action === "create_thread") {
    const res = await slackApi("POST", "chat.postMessage", {
      channel: chatId,
      text: title ? "*" + title + "*" : "New Vibex Thread",
    });
    return { ok: true, threadKey: String(res.ts || ""), threadKind: "thread", messageId: String(res.ts || "") };
  }
  if (action === "edit_text") {
    const mrkdwn = markdownToSlackMrkdwn(markdownRaw || textRaw || "");
    const blocks = buildSlackActionBlocks(mrkdwn, buttons);
    const body = { channel: chatId, ts: messageId, text: mrkdwn || " " };
    if (blocks) body.blocks = blocks;
    const res = await slackApi("POST", "chat.update", body);
    return { ok: true, messageId: String(res.ts || messageId) };
  }
  const mrkdwn = markdownRaw ? markdownToSlackMrkdwn(markdownRaw) : String(textRaw || "");
  const blocks = buildSlackActionBlocks(mrkdwn, buttons);
  const body = { channel: chatId, text: mrkdwn || " " };
  if (threadKey && threadKey !== "main") body.thread_ts = threadKey;
  if (blocks) body.blocks = blocks;
  const res = await slackApi("POST", "chat.postMessage", body);
  return { ok: true, messageId: String(res.ts || ""), channel: String(res.channel || chatId) };
}

function handleWebhookTool(event) {
  const receivedAtMs = (event && typeof event.receivedAtMs === "number" && event.receivedAtMs) || Date.now();
  let payload = event && event.json && typeof event.json === "object" ? event.json : null;
  if (!payload && event && typeof event.bodyText === "string") {
    const raw = event.bodyText.trim();
    if (raw.startsWith("{")) {
      try {
        payload = JSON.parse(raw);
      } catch {
        payload = null;
      }
    } else if (raw.startsWith("payload=")) {
      try {
        payload = JSON.parse(decodeURIComponent(raw.slice("payload=".length).split("+").join(" ")));
      } catch {
        payload = null;
      }
    }
  }
  if (!payload) return { ok: true, ignored: true, imInboundEvents: [] };
  if (payload.type === "url_verification") {
    return { ok: true, challenge: String(payload.challenge || ""), imInboundEvents: [] };
  }
  if (payload.type === "block_actions" && Array.isArray(payload.actions) && payload.actions.length > 0) {
    const act = payload.actions[0] || {};
    const chatId = String(
      (payload.channel && payload.channel.id) || (payload.container && payload.container.channel_id) || "",
    );
    const senderId = String((payload.user && payload.user.id) || "");
    const senderName = String((payload.user && (payload.user.username || payload.user.name || payload.user.id)) || senderId);
    const actionId = String(act.action_id || act.value || "");
    if (!chatId || !senderId || !actionId) return { ok: true, ignored: true, imInboundEvents: [] };
    return {
      ok: true,
      imInboundEvents: [
        {
          channelId: "slack",
          updateId: String((event && event.deliveryId) || payload.trigger_id || act.action_ts || receivedAtMs),
          chatId,
          chatType: "group",
          threadKey: String((payload.message && payload.message.thread_ts) || (payload.container && payload.container.thread_ts) || ""),
          senderId,
          senderName,
          messageId: String((payload.message && payload.message.ts) || (payload.container && payload.container.message_ts) || ""),
          text: "",
          callbackQueryId: String(payload.trigger_id || act.action_ts || "slack_cb"),
          callbackActionId: actionId,
          receivedAtMs,
        },
      ],
    };
  }
  const ev = payload.event && typeof payload.event === "object" ? payload.event : null;
  if (!ev || ev.bot_id || ev.subtype === "bot_message") {
    return { ok: true, ignored: true, imInboundEvents: [] };
  }
  if (ev.type !== "message" && ev.type !== "app_mention") {
    return { ok: true, ignored: true, imInboundEvents: [] };
  }
  const cachedBotUserId = probeInfo() && probeInfo().userId ? String(probeInfo().userId) : "";
  if (cachedBotUserId && ev.user === cachedBotUserId) {
    return { ok: true, ignored: true, imInboundEvents: [] };
  }
  const text = String(ev.text || "").trim();
  const chatId = String(ev.channel || "").trim();
  const senderId = String(ev.user || "").trim();
  if (!chatId || !senderId || !text) return { ok: true, ignored: true, imInboundEvents: [] };
  return {
    ok: true,
    imInboundEvents: [
      {
        channelId: "slack",
        updateId: String(payload.event_id || (event && event.deliveryId) || ev.ts || receivedAtMs),
        chatId,
        chatType: ev.channel_type === "im" ? "direct" : "group",
        threadKey: String(ev.thread_ts || ""),
        senderId,
        senderName: senderId,
        messageId: String(ev.ts || ""),
        text,
        receivedAtMs,
      },
    ],
  };
}

async function handlePollTool(args) {
  const nested = args && typeof args.arguments === "object" ? args.arguments : {};
  const chId = String((args && args.channelId) || nested.channelId || defaultChannelId() || "").trim();
  if (!hasBotToken() || !chId) {
    return { ok: true, skipped: true, polled: 0, imInboundEvents: [] };
  }
  const limit = Math.min(50, Math.max(1, Number(nested.limit || (args && args.limit)) || 15));
  let cursorMap = {};
  try {
    const stored = await vibex.storage.get(KV_POLL_CURSOR_KEY);
    if (stored && typeof stored === "object") cursorMap = stored;
  } catch {
    // Non-fatal
  }
  const lastTs = typeof cursorMap[chId] === "string" ? cursorMap[chId] : "";
  const query = { channel: chId, limit };
  if (lastTs) query.oldest = lastTs;
  const data = await slackApi("GET", "conversations.history", null, query);
  const rawMsgs = Array.isArray(data.messages) ? data.messages : [];
  if (rawMsgs.length === 0) return { ok: true, polled: 0, imInboundEvents: [] };
  const newestTs = String(rawMsgs[0].ts || lastTs);
  if (!lastTs) {
    cursorMap[chId] = newestTs;
    await vibex.storage.set(KV_POLL_CURSOR_KEY, cursorMap).catch(() => {});
    return { ok: true, initializedCursor: newestTs, polled: 0, imInboundEvents: [] };
  }
  const cachedBotUserId = probeInfo() && probeInfo().userId ? String(probeInfo().userId) : "";
  const events = [];
  for (const m of rawMsgs.slice().reverse()) {
    const ts = String(m.ts || "");
    if (!ts || ts === lastTs || m.bot_id || m.subtype === "bot_message") continue;
    if (cachedBotUserId && m.user === cachedBotUserId) continue;
    const senderId = String(m.user || "").trim();
    const text = String(m.text || "").trim();
    if (!senderId || !text) continue;
    events.push({
      channelId: "slack",
      updateId: "poll:" + chId + ":" + ts,
      chatId: chId,
      chatType: "group",
      threadKey: String(m.thread_ts || ""),
      senderId,
      senderName: senderId,
      messageId: ts,
      text,
      receivedAtMs: Math.round(Number(ts) * 1000) || Date.now(),
    });
  }
  if (newestTs && newestTs !== lastTs) {
    cursorMap[chId] = newestTs;
    await vibex.storage.set(KV_POLL_CURSOR_KEY, cursorMap).catch(() => {});
  }
  return { ok: true, channelId: chId, polled: events.length, imInboundEvents: events };
}

async function handleAgentToolInvoke(req) {
  const callId = req && req.callId;
  const toolName = req && req.toolName;
  const args = (req && req.arguments) || {};
  if (!callId || !toolName) return;

  try {
    await refreshConfig();
    let result;
    if (toolName === "slack_im_outbound") {
      result = await handleOutboundTool(args);
      await recordToolLog(toolName, "ok", String(args.action || "send"));
    } else if (toolName === "slack_im_probe") {
      result = await runProbe(false);
      await recordToolLog(toolName, result.ok ? "ok" : "error", result.ok ? result.botName : String(result.message || "failed"));
    } else if (toolName === "slack_webhook_ingest") {
      result = handleWebhookTool(args);
      await recordToolLog(toolName, "ok", result.challenge ? "url_verification" : "webhook ingested");
    } else if (toolName === "list_channels") {
      result = await loadChannelList();
      await recordToolLog(toolName, "ok", "Listed " + result.count + " channels");
    } else if (toolName === "read_channel_history") {
      const chId = String(args.channelId || defaultChannelId() || "").trim();
      if (!chId) throw new Error("channelId is required.");
      const endpoint = args.threadTs ? "conversations.replies" : "conversations.history";
      const params = args.threadTs
        ? { channel: chId, ts: String(args.threadTs), limit: Number(args.limit) || 25 }
        : { channel: chId, limit: Number(args.limit) || 25 };
      const data = await slackApi("GET", endpoint, null, params);
      const msgs = (Array.isArray(data.messages) ? data.messages : []).map((m) => ({
        ts: String(m.ts || ""),
        threadTs: String(m.thread_ts || ""),
        user: String(m.user || m.bot_id || "unknown"),
        text: String(m.text || ""),
      }));
      result = { channelId: chId, count: msgs.length, messages: msgs };
      await recordToolLog(toolName, "ok", "Read " + msgs.length + " messages");
    } else if (toolName === "post_message") {
      const chId = String(args.channelId || defaultChannelId() || "").trim();
      if (!chId) throw new Error("channelId is required.");
      const body = { channel: chId, text: markdownToSlackMrkdwn(String(args.text || "")) };
      if (args.threadTs) body.thread_ts = String(args.threadTs);
      const data = await slackApi("POST", "chat.postMessage", body);
      result = { ok: true, channelId: String(data.channel || chId), ts: String(data.ts || "") };
      await recordToolLog(toolName, "ok", "Posted to " + chId);
    } else if (toolName === "poll_slack_mentions") {
      result = await handlePollTool(args);
      await recordToolLog(toolName, "ok", "polled " + String(result.polled || 0) + " message(s)");
    } else {
      throw new Error("Unsupported Slack tool: " + toolName);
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
  const [locRes, themeRes] = await Promise.allSettled([
    vibex.app.locale(),
    vibex.theme.current(),
  ]);
  if (locRes.status === "fulfilled" && locRes.value) {
    const raw = locRes.value.locale || locRes.value.bcp47 || locRes.value.language;
    if (raw) activeLocale.set(resolveLocaleKey(raw));
  }
  if (themeRes.status === "fulfilled" && themeRes.value && typeof themeRes.value.isDark === "boolean") {
    isDarkTheme.set(themeRes.value.isDark);
  }
  await refreshConfig();
  if (hasBotToken()) {
    runProbe(false).catch(() => {});
    loadChannelList().catch(() => {});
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
  if (cmd === "slack.open-console") {
    vibex.ui.openSlot({ viewId: "slack-console" }).catch(() => {});
  } else if (cmd === "slack.probe-connection") {
    activeTab.set("bridge");
    runProbe(true).catch(() => {});
  } else if (cmd === "slack.send-thread-to-agent") {
    sendThreadToAgent().catch(() => {});
  }
});

host.on("theme.changed", (payload) => {
  if (payload && typeof payload.isDark === "boolean") isDarkTheme.set(payload.isDark);
});

host.on("locale.changed", (payload) => {
  const raw = typeof payload === "string" ? payload : (payload && (payload.locale || payload.bcp47));
  if (raw) activeLocale.set(resolveLocaleKey(raw));
});

host.on("settings.changed", () => {
  refreshConfig().catch(() => {});
});

host.on("visibility", (state) => {
  if (state !== "hidden") {
    refreshConfig().catch(() => {});
  }
});

// ---------------------------------------------------------------------------
// Native GPUI UI Components
// ---------------------------------------------------------------------------

const TOOL_SPECS = [
  { name: "plugin__slack-channel__slack_im_outbound", desc: "PluginImAdapter outbound transport (mrkdwn + Block Kit buttons)" },
  { name: "plugin__slack-channel__slack_im_probe", desc: "Bot health & identity probe via auth.test" },
  { name: "plugin__slack-channel__slack_webhook_ingest", desc: "HMAC-verified Events API ingestion & url_verification" },
  { name: "plugin__slack-channel__list_channels", desc: "List accessible public & private Slack channels" },
  { name: "plugin__slack-channel__read_channel_history", desc: "Read channel history or full thread replies" },
  { name: "plugin__slack-channel__post_message", desc: "Post formatted message to a Slack channel or thread" },
  { name: "plugin__slack-channel__poll_slack_mentions", desc: "Optional scheduled polling fallback for Desktop" },
];

function statusChip() {
  return View({
    class: "px-2 py-0.5 rounded-full flex-row items-center gap-1",
    get style() {
      const ok = isBotProbedOk();
      const ready = hasBotToken();
      const dark = isDarkTheme();
      return {
        backgroundColor: ok
          ? dark ? "rgba(16,185,129,0.16)" : "rgba(5,150,105,0.12)"
          : ready
            ? dark ? "rgba(99,102,241,0.16)" : "rgba(79,70,229,0.12)"
            : dark ? "rgba(245,158,11,0.16)" : "rgba(217,119,6,0.12)",
        borderWidth: 1,
        borderColor: ok ? "#10b981" : ready ? "#6366f1" : "#f59e0b",
      };
    },
    children: Text({
      class: "text-[10.5px] font-semibold",
      get style() {
        return { color: isBotProbedOk() ? "#10b981" : hasBotToken() ? "#6366f1" : "#f59e0b" };
      },
      children: () =>
        isBotProbedOk()
          ? "@" + probeInfo().botName
          : hasBotToken()
            ? t("statusReady")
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
          onPress: () => runProbe(true).then((r) => { if (r && r.ok) loadChannelList(); }),
          children: Text({
            class: "text-xs font-semibold text-primary-foreground",
            children: () => t("testBotBtn"),
          }),
        }),
      }),
    ],
  });
}

function renderChannelsTab() {
  return View({
    class: "flex-1 flex-col gap-2.5",
    children: cond(
      () => !hasBotToken(),
      () => renderSetupCard(),
      () =>
        cond(
          () => selectedChannel() !== null,
          () => renderChannelMessagesView(),
          () =>
            View({
              class: "flex-1 flex-col gap-2",
              children: [
                View({
                  class: "flex-row items-center justify-between gap-2",
                  children: [
                    Text({
                      class: "text-xs font-semibold text-foreground",
                      children: () =>
                        (probeInfo() && probeInfo().accountLabel)
                          ? probeInfo().accountLabel + " · #" + channels().length
                          : t("tabChannels"),
                    }),
                    Button({
                      class: "h-7 px-2.5 rounded-lg bg-secondary items-center justify-center",
                      onPress: () => loadChannelList(),
                      children: Text({
                        class: "text-[11px] font-medium text-secondary-foreground",
                        children: () => (isBusy() ? "…" : t("loadChannelsBtn")),
                      }),
                    }),
                  ],
                }),
                Scroll({
                  class: "flex-1",
                  contentClass: "flex-col gap-1.5 pb-3",
                  children: cond(
                    () => channels().length > 0,
                    () =>
                      View({
                        class: "flex-col gap-1.5",
                        children: each(
                          () => channels(),
                          (ch) =>
                            Button({
                              class: "p-2.5 rounded-xl bg-card border border-border flex-col items-start gap-0.5",
                              onPress: () => openChannelMessages(ch(), ""),
                              children: [
                                View({
                                  class: "w-full flex-row items-center justify-between gap-2",
                                  children: [
                                    Text({
                                      class: "text-xs font-semibold text-foreground",
                                      children: () => (ch().isPrivate ? "🔒 " : "# ") + ch().name,
                                    }),
                                    Text({
                                      class: "text-[10.5px] text-muted-foreground",
                                      children: () => ch().id,
                                    }),
                                  ],
                                }),
                                cond(
                                  () => Boolean(ch().topic),
                                  () =>
                                    Text({
                                      class: "text-[10.5px] text-muted-foreground",
                                      children: () => ch().topic,
                                    }),
                                  () => null,
                                ),
                              ],
                            }),
                          (ch) => ch.id,
                        ),
                      }),
                    () =>
                      Text({
                        class: "text-xs text-muted-foreground py-2",
                        children: () => t("emptyChannels"),
                      }),
                  ),
                }),
              ],
            }),
        ),
    ),
  });
}

function renderChannelMessagesView() {
  return View({
    class: "flex-1 flex-col gap-2",
    children: [
      View({
        class: "p-2.5 rounded-xl bg-card border border-border flex-row items-center justify-between gap-2",
        children: [
          View({
            class: "flex-row items-center gap-1.5",
            children: [
              Button({
                class: "h-7 px-2 rounded-lg bg-muted items-center justify-center",
                onPress: () => {
                  if (activeThreadTs()) {
                    openChannelMessages(selectedChannel(), "");
                  } else {
                    selectedChannel.set(null);
                  }
                },
                children: Text({
                  class: "text-[11px] font-medium text-foreground",
                  children: () => (activeThreadTs() ? t("backToChannelBtn") : t("backToChannelsBtn")),
                }),
              }),
              Text({
                class: "text-xs font-semibold text-foreground",
                children: () => {
                  const ch = selectedChannel();
                  return ch ? "#" + ch.name : "";
                },
              }),
            ],
          }),
          Button({
            class: "h-7 px-2.5 rounded-lg bg-primary items-center justify-center",
            onPress: () => sendThreadToAgent(),
            children: Text({
              class: "text-[11px] font-semibold text-primary-foreground",
              children: () => t("sendToAgentBtn"),
            }),
          }),
        ],
      }),

      Scroll({
        class: "flex-1 rounded-xl bg-card border border-border",
        contentClass: "p-2.5 flex-col gap-2",
        children: cond(
          () => messages().length > 0,
          () =>
            View({
              class: "flex-col gap-2",
              children: each(
                () => messages(),
                (msg) =>
                  View({
                    class: "p-2 rounded-lg bg-background border border-border flex-col gap-1",
                    children: [
                      View({
                        class: "flex-row items-center justify-between gap-2",
                        children: [
                          Text({
                            class: "text-[10.5px] font-semibold text-primary",
                            children: () => msg().user,
                          }),
                          cond(
                            () => Boolean(!activeThreadTs() && msg().replyCount > 0),
                            () =>
                              Button({
                                class: "px-2 py-0.5 rounded bg-muted items-center justify-center",
                                onPress: () => openChannelMessages(selectedChannel(), msg().ts),
                                children: Text({
                                  class: "text-[10px] font-medium text-foreground",
                                  children: () => msg().replyCount + " " + t("repliesLabel") + " · " + t("openThreadBtn"),
                                }),
                              }),
                            () =>
                              Text({
                                class: "text-[10px] text-muted-foreground",
                                children: () => msg().ts.slice(0, 10),
                              }),
                          ),
                        ],
                      }),
                      TextView({
                        get markdown() {
                          return msg().text || "_(empty)_";
                        },
                      }),
                    ],
                  }),
                (msg) => msg.ts,
              ),
            }),
          () =>
            Text({
              class: "text-xs text-muted-foreground",
              children: () => t("emptyMessages"),
            }),
        ),
      }),

      // Quick Message Composer
      View({
        class: "flex-row items-center gap-1.5",
        children: [
          Input({
            class: "flex-1 h-8 px-2.5 rounded-lg border border-input bg-background text-xs text-foreground",
            get placeholder() { return t("msgPlaceholder"); },
            get value() { return composeDraft(); },
            onChange: (ev) => composeDraft.set(inputText(ev)),
            onSubmit: () => submitQuickMessage(),
          }),
          Button({
            class: "h-8 px-3 rounded-lg bg-primary items-center justify-center",
            onPress: () => submitQuickMessage(),
            children: Text({
              class: "text-xs font-semibold text-primary-foreground",
              children: () => t("sendMsgBtn"),
            }),
          }),
        ],
      }),
    ],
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

function renderBridgeTab() {
  return Scroll({
    class: "flex-1",
    contentClass: "flex-col gap-2.5 pb-3",
    children: [
      // Connection Health Probe Card
      View({
        class: "p-3 rounded-xl bg-card border border-border flex-col gap-1.5",
        children: [
          View({
            class: "flex-row items-center justify-between gap-2",
            children: [
              Text({ class: "text-xs font-semibold text-foreground", children: () => t("healthHeading") }),
              Button({
                class: "h-7 px-2.5 rounded-lg bg-primary items-center justify-center",
                onPress: () => runProbe(true),
                children: Text({
                  class: "text-[11px] font-semibold text-primary-foreground",
                  children: () => (isBusy() ? "…" : t("testBotBtn")),
                }),
              }),
            ],
          }),
          kvRow(() => t("labelBot"), () => (probeInfo() && probeInfo().botName ? "@" + probeInfo().botName : "—")),
          kvRow(() => t("labelTeam"), () => (probeInfo() && probeInfo().accountLabel) || "—"),
          kvRow(() => t("labelBotToken"), () => (hasBotToken() ? t("configured") : t("notConfigured"))),
          kvRow(() => t("labelSigningSecret"), () => (hasSigningSecret() ? t("configured") : t("notConfigured"))),
          kvRow(() => t("labelDefaultChannel"), () => defaultChannelId() || "—"),
        ],
      }),

      // IM Channel Setup Instructions Card
      View({
        class: "p-3 rounded-xl bg-card border border-border flex-col gap-1.5",
        children: [
          Text({ class: "text-xs font-semibold text-foreground", children: () => t("imSetupHeading") }),
          Text({ class: "text-[11.5px] font-semibold text-primary", children: () => t("imSetupPath") }),
          Text({ class: "text-[11px] text-muted-foreground pt-1", children: () => t("imWebhookLabel") }),
          Text({ class: "text-[11px] font-medium text-foreground", children: () => t("imWebhookPath") }),
          Text({ class: "text-[11px] text-muted-foreground pt-1", children: () => t("imPollingNote") }),
        ],
      }),
    ],
  });
}

function renderToolsTab() {
  return Scroll({
    class: "flex-1",
    contentClass: "flex-col gap-2 pb-3",
    children: [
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
    { id: "channels", label: () => t("tabChannels") },
    { id: "bridge", label: () => t("tabBridge") },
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
                  refreshConfig().then(() => {
                    if (hasBotToken()) loadChannelList();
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

      // Active Tab Content
      cond(
        () => activeTab() === "channels",
        () => renderChannelsTab(),
        () =>
          cond(
            () => activeTab() === "bridge",
            () => renderBridgeTab(),
            () => renderToolsTab(),
          ),
      ),
    ],
  });
}

mount(() => App());
hydrateFromHost().catch(() => {});

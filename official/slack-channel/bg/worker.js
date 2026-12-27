import { host, vibex } from "@vibex-ai/api";

// Official Vibex Slack IM Channel — Headless Warm QuickJS Worker
// Drives PluginImAdapter (outbound + probe), HMAC-verified webhook ingestion,
// optional scheduled polling fallback, and pure-JS Slack Agent Tools on both
// Desktop and headless vibex-server.

const KV_PROBE_KEY = "slack:probe:v1";
const KV_POLL_CURSOR_KEY = "slack:poll_cursor:v1";
const KV_TOOL_LOG_KEY = "slack:tool_log:v1";

// ---------------------------------------------------------------------------
// Settings & Keychain-Backed Slack Web API Proxy
// ---------------------------------------------------------------------------

async function loadConfig() {
  const [settingsRes, botRes, sigRes] = await Promise.allSettled([
    vibex.app.settings(),
    vibex.secrets.has("botToken"),
    vibex.secrets.has("signingSecret"),
  ]);
  const values =
    settingsRes.status === "fulfilled" && settingsRes.value && settingsRes.value.values
      ? settingsRes.value.values
      : {};
  return {
    defaultChannelId: String(values.defaultChannelId || "").trim(),
    showStatusBadge: typeof values.showStatusBadge === "boolean" ? values.showStatusBadge : true,
    hasBotToken: Boolean(
      botRes.status === "fulfilled" && botRes.value && (botRes.value.configured || botRes.value.has),
    ),
    hasSigningSecret: Boolean(
      sigRes.status === "fulfilled" && sigRes.value && (sigRes.value.configured || sigRes.value.has),
    ),
  };
}

async function slackApi(method, endpoint, body, queryParams) {
  const cfg = await loadConfig();
  if (!cfg.hasBotToken) {
    throw new Error(
      "Slack botToken is not configured. Save your xoxb-... token in Config Center -> Plugins -> Slack IM Channel -> Settings.",
    );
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
    const status = res ? res.status : "network_error";
    const snippet = res && res.body ? String(res.body).slice(0, 180) : "";
    throw new Error("Slack HTTP " + status + (snippet ? ": " + snippet : ""));
  }
  const data = res.json && typeof res.json === "object" ? res.json : {};
  if (data.ok === false) {
    throw new Error("Slack API error: " + String(data.error || "unknown_error"));
  }
  return data;
}

// ---------------------------------------------------------------------------
// Markdown -> Slack mrkdwn & Block Kit Builders
// ---------------------------------------------------------------------------

function markdownToSlackMrkdwn(markdown) {
  const raw = String(markdown || "").split("\r\n").join("\n");
  if (!raw.trim()) return "";

  const codeFences = [];
  const fenceSplit = raw.split("```");
  let processed = "";
  for (let i = 0; i < fenceSplit.length; i += 1) {
    if (i % 2 === 1) {
      const token = "@@SLACKCODE_" + codeFences.length + "@@";
      codeFences.push("```" + fenceSplit[i] + "```");
      processed += token;
    } else {
      processed += fenceSplit[i];
    }
  }

  // Convert Markdown links [label](url) -> <url|label>
  const linkRe = new RegExp("\\[([^\\]]+)\\]\\((https?:\\/\\/[^)\\s]+)\\)", "g");
  processed = processed.replace(linkRe, "<$2|$1>");

  // Convert Markdown headings to bold lines
  const lines = processed.split("\n").map((line) => {
    const trimmed = line.trimStart();
    if (trimmed.startsWith("### ")) return "*" + trimmed.slice(4).trim() + "*";
    if (trimmed.startsWith("## ")) return "*" + trimmed.slice(3).trim() + "*";
    if (trimmed.startsWith("# ")) return "*" + trimmed.slice(2).trim() + "*";
    return line;
  });
  processed = lines.join("\n");

  // Convert **bold** -> *bold* and ~~strike~~ -> ~strike~
  processed = processed.replace(/\*\*([^*]+)\*\*/g, "*$1*");
  processed = processed.replace(/~~([^~]+)~~/g, "~$1~");

  for (let i = 0; i < codeFences.length; i += 1) {
    processed = processed.split("@@SLACKCODE_" + i + "@@").join(codeFences[i]);
  }
  return processed;
}

function buildSlackActionBlocks(mrkdwnText, buttons) {
  if (!Array.isArray(buttons) || buttons.length === 0) return undefined;
  const elements = buttons.slice(0, 5).map((btn, idx) => {
    const actionId = String(
      (btn && (btn.actionId || btn.action_id)) || "vibex_action_" + idx,
    ).slice(0, 255);
    const label = String((btn && (btn.label || btn.text)) || "Action").slice(0, 75);
    return {
      type: "button",
      action_id: actionId,
      text: {
        type: "plain_text",
        text: label,
        emoji: true,
      },
      value: actionId.slice(0, 2000),
    };
  });
  return [
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text: String(mrkdwnText || " ").slice(0, 2900),
      },
    },
    {
      type: "actions",
      elements,
    },
  ];
}

// ---------------------------------------------------------------------------
// PluginImAdapter Tools: slack_im_probe, slack_im_outbound, slack_webhook_ingest
// ---------------------------------------------------------------------------

async function handleSlackImProbe() {
  const cfg = await loadConfig();
  if (!cfg.hasBotToken) {
    return {
      ok: false,
      botName: null,
      accountLabel: null,
      message: "Slack botToken is not configured in plugin Settings.",
      warnings: ["Configure botToken (xoxb-...) in Config Center -> Plugins -> Slack IM Channel -> Settings."],
    };
  }
  try {
    const data = await slackApi("POST", "auth.test", {});
    const warnings = [];
    if (!cfg.hasSigningSecret) {
      warnings.push("signingSecret is not set (required for inbound Slack Events API webhooks).");
    }
    const probeResult = {
      ok: true,
      botName: String(data.user || data.bot_id || "slack-bot"),
      accountLabel: String(data.team || data.url || "Slack"),
      userId: String(data.user_id || ""),
      teamId: String(data.team_id || ""),
      botId: String(data.bot_id || ""),
      warnings,
      probedAtMs: Date.now(),
    };
    try {
      await vibex.storage.set(KV_PROBE_KEY, probeResult);
    } catch {
      // Non-fatal
    }
    return probeResult;
  } catch (err) {
    const msg = err && err.message ? String(err.message) : String(err);
    return {
      ok: false,
      botName: null,
      accountLabel: null,
      message: msg,
      warnings: [msg],
    };
  }
}

async function handleSlackImOutbound(args) {
  const cfg = await loadConfig();
  const envelope = args && typeof args === "object" ? args : {};
  const payload =
    envelope.payload && typeof envelope.payload === "object" ? envelope.payload : envelope;

  const action = String(envelope.action || payload.action || "send_text").trim();
  const chatId = String(payload.chatId || envelope.chatId || cfg.defaultChannelId || "").trim();
  const threadKey = String(payload.threadKey || envelope.threadKey || "").trim();
  const textRaw = payload.text !== undefined ? payload.text : envelope.text;
  const markdownRaw = payload.markdown !== undefined ? payload.markdown : envelope.markdown;
  const messageId = String(payload.messageId || envelope.messageId || "").trim();
  const buttons = Array.isArray(payload.buttons)
    ? payload.buttons
    : Array.isArray(envelope.buttons)
      ? envelope.buttons
      : [];
  const callbackQueryId = String(
    payload.callbackQueryId || envelope.callbackQueryId || "",
  ).trim();
  const title = String(payload.title || envelope.title || "").trim();

  if (action === "answer_callback") {
    return { ok: true, callbackQueryId };
  }

  if (!chatId) {
    throw new Error("Slack outbound action requires chatId (or defaultChannelId in Settings).");
  }

  if (action === "create_thread") {
    const starter = title ? "*" + title + "*" : "New Vibex Thread";
    const data = await slackApi("POST", "chat.postMessage", {
      channel: chatId,
      text: starter,
    });
    const ts = String(data.ts || "");
    return {
      ok: true,
      threadKey: ts,
      threadKind: "thread",
      messageId: ts,
    };
  }

  if (action === "edit_text") {
    if (!messageId) {
      throw new Error("edit_text requires messageId (Slack message ts).");
    }
    const mrkdwn = markdownRaw
      ? markdownToSlackMrkdwn(markdownRaw)
      : markdownToSlackMrkdwn(textRaw || "");
    const blocks = buildSlackActionBlocks(mrkdwn, buttons);
    const body = {
      channel: chatId,
      ts: messageId,
      text: mrkdwn || " ",
    };
    if (blocks) body.blocks = blocks;
    const data = await slackApi("POST", "chat.update", body);
    return {
      ok: true,
      messageId: String(data.ts || messageId),
    };
  }

  // Default: send_text / send_markdown
  const mrkdwn =
    action === "send_markdown" && markdownRaw
      ? markdownToSlackMrkdwn(markdownRaw)
      : markdownRaw
        ? markdownToSlackMrkdwn(markdownRaw)
        : String(textRaw || "");
  const blocks = buildSlackActionBlocks(mrkdwn, buttons);
  const body = {
    channel: chatId,
    text: mrkdwn || " ",
  };
  if (threadKey && threadKey !== "main") {
    body.thread_ts = threadKey;
  }
  if (blocks) {
    body.blocks = blocks;
  }
  const data = await slackApi("POST", "chat.postMessage", body);
  return {
    ok: true,
    messageId: String(data.ts || ""),
    channel: String(data.channel || chatId),
  };
}

function parseWebhookBody(event) {
  if (event && event.json && typeof event.json === "object") {
    return event.json;
  }
  const raw = event && typeof event.bodyText === "string" ? event.bodyText.trim() : "";
  if (!raw) return null;
  if (raw.startsWith("{")) {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  // Slack interactive payloads arrive as URL-encoded `payload=<json>`
  if (raw.startsWith("payload=")) {
    try {
      const decoded = decodeURIComponent(raw.slice("payload=".length).split("+").join(" "));
      return JSON.parse(decoded);
    } catch {
      return null;
    }
  }
  return null;
}

async function handleSlackWebhookIngest(event) {
  const receivedAtMs =
    event && typeof event.receivedAtMs === "number" && event.receivedAtMs > 0
      ? event.receivedAtMs
      : Date.now();
  const deliveryId = event && event.deliveryId ? String(event.deliveryId) : "";
  const payload = parseWebhookBody(event);

  if (!payload || typeof payload !== "object") {
    return { ok: true, ignored: true, imInboundEvents: [] };
  }

  // 1. Slack Events API URL Verification handshake
  if (payload.type === "url_verification") {
    return {
      ok: true,
      challenge: String(payload.challenge || ""),
      imInboundEvents: [],
    };
  }

  // 2. Slack Block Kit interactive button callback
  if (payload.type === "block_actions" && Array.isArray(payload.actions) && payload.actions.length > 0) {
    const act = payload.actions[0] || {};
    const chatId = String(
      (payload.channel && payload.channel.id) || (payload.container && payload.container.channel_id) || "",
    );
    const senderId = String((payload.user && payload.user.id) || "");
    const senderName = String(
      (payload.user && (payload.user.username || payload.user.name || payload.user.id)) || senderId,
    );
    const msgTs = String(
      (payload.message && payload.message.ts) ||
        (payload.container && payload.container.message_ts) ||
        "",
    );
    const threadKey = String(
      (payload.message && payload.message.thread_ts) ||
        (payload.container && payload.container.thread_ts) ||
        "",
    );
    const actionId = String(act.action_id || act.value || "");
    if (!chatId || !senderId || !actionId) {
      return { ok: true, ignored: true, imInboundEvents: [] };
    }
    return {
      ok: true,
      imInboundEvents: [
        {
          channelId: "slack",
          updateId: deliveryId || String(payload.trigger_id || act.action_ts || receivedAtMs),
          chatId,
          chatType: "group",
          threadKey,
          senderId,
          senderName,
          messageId: msgTs,
          text: "",
          callbackQueryId: String(payload.trigger_id || act.action_ts || "slack_cb"),
          callbackActionId: actionId,
          receivedAtMs,
        },
      ],
    };
  }

  // 3. Slack Events API event_callback (message / app_mention)
  const ev = payload.event && typeof payload.event === "object" ? payload.event : null;
  if (!ev) {
    return { ok: true, ignored: true, imInboundEvents: [] };
  }

  // Ignore bot messages and non-content subtypes to prevent echo loops
  if (
    ev.bot_id ||
    ev.subtype === "bot_message" ||
    ev.subtype === "message_changed" ||
    ev.subtype === "message_deleted" ||
    ev.subtype === "channel_join" ||
    ev.subtype === "channel_leave"
  ) {
    return { ok: true, ignored: true, reason: "bot_or_system_event", imInboundEvents: [] };
  }

  if (ev.type !== "message" && ev.type !== "app_mention") {
    return { ok: true, ignored: true, reason: "unsupported_event_type", imInboundEvents: [] };
  }

  let cachedBotUserId = "";
  try {
    const cachedProbe = await vibex.storage.get(KV_PROBE_KEY);
    if (cachedProbe && typeof cachedProbe.userId === "string") {
      cachedBotUserId = cachedProbe.userId;
    }
  } catch {
    // Non-fatal
  }
  if (cachedBotUserId && ev.user === cachedBotUserId) {
    return { ok: true, ignored: true, reason: "self_message", imInboundEvents: [] };
  }

  const chatId = String(ev.channel || "").trim();
  const senderId = String(ev.user || "").trim();
  const text = String(ev.text || "").trim();
  const messageId = String(ev.ts || "").trim();
  if (!chatId || !senderId || !text) {
    return { ok: true, ignored: true, imInboundEvents: [] };
  }

  const updateId = String(
    payload.event_id || deliveryId || ev.client_msg_id || messageId || "slack-" + receivedAtMs,
  );
  const chatType = ev.channel_type === "im" ? "direct" : "group";
  const threadKey = String(ev.thread_ts || "");

  return {
    ok: true,
    imInboundEvents: [
      {
        channelId: "slack",
        updateId,
        chatId,
        chatType,
        threadKey,
        senderId,
        senderName: senderId,
        messageId,
        text,
        receivedAtMs,
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// General Agent Tools & Optional Desktop Polling Fallback
// ---------------------------------------------------------------------------

async function handleListChannels(args) {
  const types = String((args && args.types) || "public_channel,private_channel").trim();
  const limit = Math.min(200, Math.max(1, Number(args && args.limit) || 50));
  const data = await slackApi("GET", "conversations.list", null, {
    types,
    exclude_archived: "true",
    limit,
  });
  const channels = (Array.isArray(data.channels) ? data.channels : []).map((ch) => ({
    id: String(ch.id || ""),
    name: String(ch.name || ""),
    isPrivate: Boolean(ch.is_private),
    isMember: Boolean(ch.is_member),
    numMembers: typeof ch.num_members === "number" ? ch.num_members : 0,
    topic: String((ch.topic && ch.topic.value) || ""),
    purpose: String((ch.purpose && ch.purpose.value) || ""),
  }));
  return { count: channels.length, channels };
}

async function handleReadChannelHistory(args) {
  const cfg = await loadConfig();
  const channelId = String((args && args.channelId) || cfg.defaultChannelId || "").trim();
  if (!channelId) {
    throw new Error("channelId is required (pass channelId or set defaultChannelId in Settings).");
  }
  const threadTs = String((args && args.threadTs) || "").trim();
  const limit = Math.min(100, Math.max(1, Number(args && args.limit) || 25));

  const endpoint = threadTs ? "conversations.replies" : "conversations.history";
  const params = threadTs
    ? { channel: channelId, ts: threadTs, limit }
    : { channel: channelId, limit };
  const data = await slackApi("GET", endpoint, null, params);
  const messages = (Array.isArray(data.messages) ? data.messages : []).map((m) => ({
    ts: String(m.ts || ""),
    threadTs: String(m.thread_ts || ""),
    user: String(m.user || m.bot_id || "unknown"),
    isBot: Boolean(m.bot_id || m.subtype === "bot_message"),
    replyCount: typeof m.reply_count === "number" ? m.reply_count : 0,
    text: String(m.text || ""),
  }));
  return {
    channelId,
    threadTs: threadTs || null,
    count: messages.length,
    messages,
  };
}

async function handlePostMessage(args) {
  const cfg = await loadConfig();
  const channelId = String((args && args.channelId) || cfg.defaultChannelId || "").trim();
  const textRaw = String((args && args.text) || "").trim();
  const threadTs = String((args && args.threadTs) || "").trim();
  if (!channelId) {
    throw new Error("channelId is required (pass channelId or set defaultChannelId in Settings).");
  }
  if (!textRaw) {
    throw new Error("text is required.");
  }
  const mrkdwn = markdownToSlackMrkdwn(textRaw);
  const body = {
    channel: channelId,
    text: mrkdwn,
  };
  if (threadTs) body.thread_ts = threadTs;
  const data = await slackApi("POST", "chat.postMessage", body);
  return {
    ok: true,
    channelId: String(data.channel || channelId),
    ts: String(data.ts || ""),
    threadTs: threadTs || null,
  };
}

async function handlePollSlackMentions(args) {
  const cfg = await loadConfig();
  const nested = args && typeof args.arguments === "object" ? args.arguments : {};
  const channelId = String(
    (args && args.channelId) || nested.channelId || cfg.defaultChannelId || "",
  ).trim();
  if (!cfg.hasBotToken || !channelId) {
    return {
      ok: true,
      skipped: true,
      reason: !cfg.hasBotToken ? "botToken_missing" : "defaultChannelId_missing",
      imInboundEvents: [],
    };
  }
  const limit = Math.min(50, Math.max(1, Number(nested.limit || (args && args.limit)) || 15));
  let cursorMap = {};
  try {
    const stored = await vibex.storage.get(KV_POLL_CURSOR_KEY);
    if (stored && typeof stored === "object") cursorMap = stored;
  } catch {
    // Non-fatal
  }
  const lastTs = typeof cursorMap[channelId] === "string" ? cursorMap[channelId] : "";
  const query = { channel: channelId, limit };
  if (lastTs) query.oldest = lastTs;

  const data = await slackApi("GET", "conversations.history", null, query);
  const rawMsgs = Array.isArray(data.messages) ? data.messages : [];
  if (rawMsgs.length === 0) {
    return { ok: true, polled: 0, imInboundEvents: [] };
  }

  let cachedBotUserId = "";
  try {
    const cachedProbe = await vibex.storage.get(KV_PROBE_KEY);
    if (cachedProbe && typeof cachedProbe.userId === "string") {
      cachedBotUserId = cachedProbe.userId;
    }
  } catch {
    // Non-fatal
  }

  // First run initializes cursor to the newest message without replaying old history
  const newestTs = String(rawMsgs[0].ts || lastTs);
  if (!lastTs) {
    cursorMap[channelId] = newestTs;
    try {
      await vibex.storage.set(KV_POLL_CURSOR_KEY, cursorMap);
    } catch {
      // Non-fatal
    }
    return { ok: true, initializedCursor: newestTs, polled: 0, imInboundEvents: [] };
  }

  const events = [];
  const chronological = rawMsgs.slice().reverse();
  for (const m of chronological) {
    const ts = String(m.ts || "");
    if (!ts || ts === lastTs) continue;
    if (m.bot_id || m.subtype === "bot_message") continue;
    if (cachedBotUserId && m.user === cachedBotUserId) continue;
    const senderId = String(m.user || "").trim();
    const text = String(m.text || "").trim();
    if (!senderId || !text) continue;
    events.push({
      channelId: "slack",
      updateId: "poll:" + channelId + ":" + ts,
      chatId: channelId,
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
    cursorMap[channelId] = newestTs;
    try {
      await vibex.storage.set(KV_POLL_CURSOR_KEY, cursorMap);
    } catch {
      // Non-fatal
    }
  }

  return {
    ok: true,
    channelId,
    polled: events.length,
    imInboundEvents: events,
  };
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
    // Non-fatal
  }
}

host.on("agent.tool.invoke", async (req) => {
  const callId = req && req.callId;
  const toolName = req && req.toolName;
  const args = (req && req.arguments) || {};
  if (!callId || !toolName) return;

  try {
    let result;
    if (toolName === "slack_im_outbound") {
      result = await handleSlackImOutbound(args);
      await recordToolLog(toolName, "ok", String(args.action || "send") + " -> " + String(result.messageId || result.threadKey || "ok"));
    } else if (toolName === "slack_im_probe") {
      result = await handleSlackImProbe();
      await recordToolLog(toolName, result.ok ? "ok" : "error", result.ok ? result.botName + " @ " + result.accountLabel : String(result.message || "probe failed"));
    } else if (toolName === "slack_webhook_ingest") {
      result = await handleSlackWebhookIngest(args);
      const count = Array.isArray(result.imInboundEvents) ? result.imInboundEvents.length : 0;
      await recordToolLog(toolName, "ok", result.challenge ? "url_verification" : "ingested " + count + " event(s)");
    } else if (toolName === "poll_slack_mentions") {
      result = await handlePollSlackMentions(args);
      await recordToolLog(toolName, "ok", "polled " + String(result.polled || 0) + " message(s)");
    } else if (toolName === "list_channels") {
      result = await handleListChannels(args);
      await recordToolLog(toolName, "ok", "Listed " + result.count + " channels");
    } else if (toolName === "read_channel_history") {
      result = await handleReadChannelHistory(args);
      await recordToolLog(toolName, "ok", "Read " + result.count + " messages from " + result.channelId);
    } else if (toolName === "post_message") {
      result = await handlePostMessage(args);
      await recordToolLog(toolName, "ok", "Posted to " + result.channelId);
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
      // Ignore if host request timed out
    }
  }
});

host.on("webhook.received", (event) => {
  handleSlackWebhookIngest(event).catch(() => {});
});

host.on("schedule.tick", (tick) => {
  handlePollSlackMentions(tick || {}).catch(() => {});
});

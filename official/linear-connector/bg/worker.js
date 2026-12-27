import { host, vibex } from "@vibex-ai/api";

// Official Vibex Linear Connector — Headless Warm QuickJS Background Worker
// Maintains warm-pool GraphQL client + team/workflow-state cache across invocations
// on Desktop (headless) and vibex-server.

const LINEAR_GRAPHQL_URL = "https://api.linear.app/graphql";
const TEAM_CACHE_TTL_MS = 5 * 60 * 1000;

const KV_WEBHOOK_EVENTS_KEY = "linear:webhook_events:v1";
const KV_TOOL_LOG_KEY = "linear:tool_log:v1";

// Warm-pool in-memory cache for teams & workflow states.
const warmCache = {
  teamsFetchedAtMs: 0,
  teams: [],
  byKey: new Map(),
  byId: new Map(),
};

const QUERY_LIST_TEAMS = `
query ListTeams {
  teams(first: 50) {
    nodes {
      id
      key
      name
      states {
        nodes {
          id
          name
          type
        }
      }
    }
  }
}
`;

const QUERY_LIST_ISSUES = `
query ListIssues($first: Int!, $filter: IssueFilter) {
  issues(first: $first, filter: $filter, orderBy: updatedAt) {
    nodes {
      id
      identifier
      title
      priority
      priorityLabel
      url
      branchName
      updatedAt
      state {
        id
        name
        type
        color
      }
      team {
        id
        key
        name
      }
      assignee {
        id
        name
        displayName
      }
      labels {
        nodes {
          id
          name
          color
        }
      }
    }
  }
}
`;

const QUERY_GET_ISSUE = `
query GetIssue($id: String!) {
  issue(id: $id) {
    id
    identifier
    title
    description
    priority
    priorityLabel
    url
    branchName
    createdAt
    updatedAt
    state {
      id
      name
      type
      color
    }
    team {
      id
      key
      name
    }
    assignee {
      id
      name
      displayName
      email
    }
    labels {
      nodes {
        id
        name
        color
      }
    }
    comments(first: 25) {
      nodes {
        id
        body
        createdAt
        user {
          id
          name
          displayName
        }
      }
    }
  }
}
`;

const MUTATION_CREATE_ISSUE = `
mutation CreateIssue($input: IssueCreateInput!) {
  issueCreate(input: $input) {
    success
    issue {
      id
      identifier
      title
      description
      priority
      priorityLabel
      url
      branchName
      updatedAt
      state {
        id
        name
        type
        color
      }
      team {
        id
        key
        name
      }
      assignee {
        id
        name
        displayName
      }
      labels {
        nodes {
          id
          name
          color
        }
      }
    }
  }
}
`;

const MUTATION_UPDATE_ISSUE_STATE = `
mutation UpdateIssueState($id: String!, $stateId: String!) {
  issueUpdate(id: $id, input: { stateId: $stateId }) {
    success
    issue {
      id
      identifier
      title
      url
      state {
        id
        name
        type
        color
      }
      team {
        id
        key
        name
      }
    }
  }
}
`;

const MUTATION_ADD_COMMENT = `
mutation AddComment($issueId: String!, $body: String!) {
  commentCreate(input: { issueId: $issueId, body: $body }) {
    success
    comment {
      id
      body
      createdAt
      user {
        id
        name
        displayName
      }
    }
  }
}
`;

function clampInt(raw, min, max, fallback) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

function safeJsonParse(raw) {
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function loadSettings() {
  const res = await vibex.app.settings();
  const values = (res && res.values) || {};
  return {
    defaultTeamKey: String(values.defaultTeamKey || "").trim().toUpperCase(),
    autoCommentOnCommit: Boolean(values.autoCommentOnCommit),
    showStatusBadge: typeof values.showStatusBadge === "boolean" ? values.showStatusBadge : true,
  };
}

async function resolveAuthHeader() {
  const [oauthRes, secRes] = await Promise.allSettled([
    vibex.auth.status(),
    vibex.secrets.has("apiKey"),
  ]);
  const oauthConnected =
    oauthRes.status === "fulfilled" && Boolean(oauthRes.value && oauthRes.value.connected);
  if (oauthConnected) {
    return "Bearer ${oauth:access_token}";
  }
  const hasApiKey =
    secRes.status === "fulfilled" &&
    Boolean(secRes.value && (secRes.value.configured || secRes.value.has));
  if (hasApiKey) {
    // Linear Personal API keys must NOT use a "Bearer " prefix.
    return "${secret:apiKey}";
  }
  throw new Error(
    "Linear credentials are not configured. Save apiKey in Settings or connect Linear OAuth first.",
  );
}

async function linearGraphql(query, variables) {
  const authHeader = await resolveAuthHeader();
  const res = await vibex.http.request({
    method: "POST",
    url: LINEAR_GRAPHQL_URL,
    headers: {
      Authorization: authHeader,
      "Content-Type": "application/json",
    },
    body: {
      query,
      variables: variables || {},
    },
  });
  if (!res || !res.ok) {
    const detail =
      (res && res.json && Array.isArray(res.json.errors) && res.json.errors[0] && res.json.errors[0].message) ||
      (res && res.body ? String(res.body).slice(0, 240) : "HTTP " + (res ? res.status : "error"));
    throw new Error("Linear API error (" + (res ? res.status : "network") + "): " + detail);
  }
  const payload = res.json !== undefined && res.json !== null ? res.json : safeJsonParse(res.body) || {};
  if (Array.isArray(payload.errors) && payload.errors.length > 0) {
    const msgs = payload.errors.map((e) => (e && e.message ? String(e.message) : "GraphQL error"));
    throw new Error("Linear GraphQL error: " + msgs.join("; "));
  }
  return payload.data || {};
}

async function getTeamsCached(forceRefresh) {
  const now = Date.now();
  if (!forceRefresh && warmCache.teams.length > 0 && now - warmCache.teamsFetchedAtMs < TEAM_CACHE_TTL_MS) {
    return warmCache.teams;
  }
  const data = await linearGraphql(QUERY_LIST_TEAMS, {});
  const rawTeams = data && data.teams && Array.isArray(data.teams.nodes) ? data.teams.nodes : [];
  const teams = rawTeams.map((team) => ({
    id: String(team.id || ""),
    key: String(team.key || "").toUpperCase(),
    name: String(team.name || ""),
    states:
      team.states && Array.isArray(team.states.nodes)
        ? team.states.nodes.map((s) => ({
            id: String(s.id || ""),
            name: String(s.name || ""),
            type: String(s.type || ""),
          }))
        : [],
  }));
  warmCache.teamsFetchedAtMs = now;
  warmCache.teams = teams;
  warmCache.byKey = new Map();
  warmCache.byId = new Map();
  for (const team of teams) {
    warmCache.byKey.set(team.key, team);
    warmCache.byId.set(team.id, team);
  }
  return teams;
}

function summarizeIssue(node) {
  const item = node && typeof node === "object" ? node : {};
  const state = item.state && typeof item.state === "object" ? item.state : {};
  const team = item.team && typeof item.team === "object" ? item.team : {};
  const assignee = item.assignee && typeof item.assignee === "object" ? item.assignee : null;
  const labelNodes = item.labels && Array.isArray(item.labels.nodes) ? item.labels.nodes : [];
  const commentNodes = item.comments && Array.isArray(item.comments.nodes) ? item.comments.nodes : [];
  return {
    id: String(item.id || ""),
    identifier: String(item.identifier || ""),
    title: String(item.title || "Untitled Issue"),
    description: typeof item.description === "string" ? item.description : "",
    priority: typeof item.priority === "number" ? item.priority : 0,
    priorityLabel: String(item.priorityLabel || priorityName(item.priority)),
    url: String(item.url || ""),
    branchName: String(item.branchName || ""),
    createdAt: String(item.createdAt || ""),
    updatedAt: String(item.updatedAt || ""),
    stateId: String(state.id || ""),
    stateName: String(state.name || ""),
    stateType: String(state.type || ""),
    stateColor: String(state.color || ""),
    teamId: String(team.id || ""),
    teamKey: String(team.key || ""),
    teamName: String(team.name || ""),
    assigneeName: assignee ? String(assignee.displayName || assignee.name || "") : "",
    labels: labelNodes.map((l) => String(l.name || "")).filter(Boolean),
    comments: commentNodes.map((c) => ({
      id: String(c.id || ""),
      body: String(c.body || ""),
      createdAt: String(c.createdAt || ""),
      author: c.user ? String(c.user.displayName || c.user.name || "Unknown") : "Unknown",
    })),
  };
}

function priorityName(p) {
  const n = Number(p);
  if (n === 1) return "Urgent";
  if (n === 2) return "High";
  if (n === 3) return "Medium";
  if (n === 4) return "Low";
  return "No priority";
}

function parseIssueIdentifier(raw) {
  const m = /^([A-Za-z]{2,10})-(\d+)$/.exec(String(raw || "").trim());
  if (!m) return null;
  return { teamKey: m[1].toUpperCase(), number: Number(m[2]) };
}

async function listIssues(args) {
  const settings = await loadSettings();
  const limit = clampInt(args && args.limit, 1, 50, 15);
  const queryText = String((args && args.query) || "").trim();
  const teamKey = String((args && args.teamKey) || settings.defaultTeamKey || "").trim().toUpperCase();
  const stateName = String((args && args.stateName) || "").trim();
  const assigneeOnly = Boolean(args && args.assigneeOnly);

  const filter = {};
  if (teamKey) {
    filter.team = { key: { eqIgnoreCase: teamKey } };
  }
  if (stateName) {
    filter.state = { name: { eqIgnoreCase: stateName } };
  }
  if (assigneeOnly) {
    filter.assignee = { isMe: { eq: true } };
  }
  if (queryText) {
    const parsedId = parseIssueIdentifier(queryText);
    if (parsedId) {
      filter.team = { key: { eqIgnoreCase: parsedId.teamKey } };
      filter.number = { eq: parsedId.number };
    } else {
      filter.or = [
        { title: { containsIgnoreCase: queryText } },
        { description: { containsIgnoreCase: queryText } },
      ];
    }
  }

  const variables = { first: limit };
  if (Object.keys(filter).length > 0) {
    variables.filter = filter;
  }
  const data = await linearGraphql(QUERY_LIST_ISSUES, variables);
  const nodes = data && data.issues && Array.isArray(data.issues.nodes) ? data.issues.nodes : [];
  const issues = nodes.map(summarizeIssue);
  return {
    teamKey: teamKey || null,
    count: issues.length,
    issues,
  };
}

async function getIssue(args) {
  const identifierOrId = String((args && args.identifierOrId) || "").trim();
  if (!identifierOrId) throw new Error("identifierOrId is required");
  const data = await linearGraphql(QUERY_GET_ISSUE, { id: identifierOrId });
  if (!data || !data.issue) {
    throw new Error("Linear issue not found: " + identifierOrId);
  }
  return summarizeIssue(data.issue);
}

async function createIssue(args) {
  const settings = await loadSettings();
  const title = String((args && args.title) || "").trim();
  if (!title) throw new Error("title is required");
  const requestedTeamKey = String((args && args.teamKey) || settings.defaultTeamKey || "")
    .trim()
    .toUpperCase();
  const teams = await getTeamsCached(false);
  let targetTeam = requestedTeamKey ? warmCache.byKey.get(requestedTeamKey) : teams[0];
  if (!targetTeam && requestedTeamKey) {
    await getTeamsCached(true);
    targetTeam = warmCache.byKey.get(requestedTeamKey);
  }
  if (!targetTeam) {
    throw new Error(
      requestedTeamKey
        ? "Linear team not found for key: " + requestedTeamKey
        : "No Linear teams available for this account.",
    );
  }
  const input = {
    teamId: targetTeam.id,
    title,
  };
  if (typeof args.description === "string" && args.description.trim()) {
    input.description = args.description.trim();
  }
  if (args.priority !== undefined && args.priority !== null) {
    input.priority = clampInt(args.priority, 0, 4, 0);
  }
  const data = await linearGraphql(MUTATION_CREATE_ISSUE, { input });
  const payload = data && data.issueCreate;
  if (!payload || !payload.success || !payload.issue) {
    throw new Error("Linear issueCreate mutation did not succeed");
  }
  return summarizeIssue(payload.issue);
}

async function updateIssueState(args) {
  const identifierOrId = String((args && args.identifierOrId) || "").trim();
  const stateName = String((args && args.stateName) || "").trim();
  if (!identifierOrId) throw new Error("identifierOrId is required");
  if (!stateName) throw new Error("stateName is required");

  const issue = await getIssue({ identifierOrId });
  await getTeamsCached(false);
  let team = warmCache.byId.get(issue.teamId) || warmCache.byKey.get(issue.teamKey.toUpperCase());
  if (!team) {
    await getTeamsCached(true);
    team = warmCache.byId.get(issue.teamId) || warmCache.byKey.get(issue.teamKey.toUpperCase());
  }
  if (!team) {
    throw new Error("Could not resolve workflow states for team " + (issue.teamKey || issue.teamId));
  }
  const targetLc = stateName.toLowerCase();
  const match =
    team.states.find((s) => s.name.toLowerCase() === targetLc) ||
    team.states.find((s) => s.name.toLowerCase().includes(targetLc));
  if (!match) {
    const names = team.states.map((s) => s.name).join(", ");
    throw new Error("Workflow state '" + stateName + "' not found for team " + team.key + ". Available: " + names);
  }
  const data = await linearGraphql(MUTATION_UPDATE_ISSUE_STATE, {
    id: issue.id,
    stateId: match.id,
  });
  const payload = data && data.issueUpdate;
  if (!payload || !payload.success || !payload.issue) {
    throw new Error("Linear issueUpdate mutation did not succeed");
  }
  return {
    ok: true,
    issue: summarizeIssue(payload.issue),
    previousState: issue.stateName,
    newState: match.name,
  };
}

async function addComment(args) {
  const identifierOrId = String((args && args.identifierOrId) || "").trim();
  const body = String((args && args.body) || "").trim();
  if (!identifierOrId) throw new Error("identifierOrId is required");
  if (!body) throw new Error("body is required");
  const issue = await getIssue({ identifierOrId });
  const data = await linearGraphql(MUTATION_ADD_COMMENT, {
    issueId: issue.id,
    body,
  });
  const payload = data && data.commentCreate;
  if (!payload || !payload.success || !payload.comment) {
    throw new Error("Linear commentCreate mutation did not succeed");
  }
  return {
    ok: true,
    issueId: issue.id,
    identifier: issue.identifier,
    commentId: String(payload.comment.id || ""),
    createdAt: String(payload.comment.createdAt || new Date().toISOString()),
  };
}

function extractLinearIdentifiers(text) {
  const source = String(text || "");
  const matches = source.match(/\b[A-Z]{2,10}-\d+\b/g) || [];
  const seen = new Set();
  const unique = [];
  for (const id of matches) {
    if (!seen.has(id)) {
      seen.add(id);
      unique.push(id);
    }
  }
  return unique.slice(0, 6);
}

async function onGitCommit(args) {
  const settings = await loadSettings();
  const nested = args && args.payload && typeof args.payload === "object" ? args.payload : {};
  const message = String(
    (args && args.message) ??
      nested.message ??
      nested.commitMessage ??
      nested.summary ??
      "",
  ).trim();
  const commitHash = String(
    (args && args.commitHash) ?? nested.commitHash ?? nested.hash ?? nested.sha ?? "",
  ).trim();
  const branch = String((args && args.branch) ?? nested.branch ?? nested.ref ?? "").trim();

  const matchedIdentifiers = extractLinearIdentifiers(message);
  if (matchedIdentifiers.length === 0) {
    return {
      matchedIdentifiers: [],
      autoCommentEnabled: settings.autoCommentOnCommit,
      postedComments: [],
    };
  }
  if (!settings.autoCommentOnCommit) {
    return {
      matchedIdentifiers,
      autoCommentEnabled: false,
      postedComments: [],
      skippedReason: "autoCommentOnCommit setting is disabled",
    };
  }
  const shortHash = commitHash ? commitHash.slice(0, 8) : "commit";
  const firstLine = message.split("\n")[0].slice(0, 180);
  const commentBody =
    "Commit `" +
    shortHash +
    "`" +
    (branch ? " on branch `" + branch + "`" : "") +
    ":\n\n> " +
    firstLine;

  const postedComments = [];
  const failures = [];
  for (const identifier of matchedIdentifiers) {
    try {
      const posted = await addComment({ identifierOrId: identifier, body: commentBody });
      postedComments.push(posted);
    } catch (err) {
      failures.push({
        identifier,
        error: err && err.message ? err.message : String(err),
      });
    }
  }
  return {
    matchedIdentifiers,
    autoCommentEnabled: true,
    postedComments,
    failures,
  };
}

async function handleWebhook(args) {
  const payloadObj =
    (args && args.json && typeof args.json === "object" ? args.json : null) ||
    safeJsonParse(args && args.bodyText) ||
    (args && typeof args === "object" ? args : {});
  const data = payloadObj && typeof payloadObj.data === "object" && payloadObj.data ? payloadObj.data : {};
  const eventRecord = {
    id: String((args && args.deliveryId) || "lwh-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6)),
    receivedAt: new Date(Number((args && args.receivedAtMs) || Date.now())).toISOString(),
    eventType: String((args && args.eventType) || payloadObj.type || "Issue"),
    action: String(payloadObj.action || "update"),
    issueId: String(data.issueId || data.id || ""),
    identifier: String(data.identifier || (data.issue && data.issue.identifier) || ""),
    title: String(data.title || (data.issue && data.issue.title) || data.body || "Linear Webhook Event").slice(0, 180),
    stateName: String((data.state && data.state.name) || ""),
    url: String(payloadObj.url || data.url || ""),
  };

  let existing = [];
  try {
    const stored = await vibex.storage.get(KV_WEBHOOK_EVENTS_KEY);
    if (Array.isArray(stored)) existing = stored;
  } catch {
    // Non-fatal
  }
  const nextEvents = [eventRecord, ...existing.filter((e) => e && e.id !== eventRecord.id)].slice(0, 30);
  try {
    await vibex.storage.set(KV_WEBHOOK_EVENTS_KEY, nextEvents);
  } catch {
    // Non-fatal
  }
  return {
    accepted: true,
    event: eventRecord,
    storedEventsCount: nextEvents.length,
  };
}

async function recordToolLog(toolName, status, summary) {
  const entry = {
    id: Date.now() + "-" + Math.random().toString(36).slice(2, 6),
    toolName,
    status,
    source: "worker",
    summary: String(summary || "").slice(0, 160),
    at: new Date().toISOString().slice(11, 19),
  };
  try {
    const existing = await vibex.storage.get(KV_TOOL_LOG_KEY);
    const list = Array.isArray(existing) ? existing : [];
    await vibex.storage.set(KV_TOOL_LOG_KEY, [entry, ...list].slice(0, 20));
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
    if (toolName === "list_issues") {
      result = await listIssues(args);
      await recordToolLog(toolName, "ok", "Listed " + result.count + " issues");
    } else if (toolName === "get_issue") {
      result = await getIssue(args);
      await recordToolLog(toolName, "ok", result.identifier + " " + result.title);
    } else if (toolName === "create_issue") {
      result = await createIssue(args);
      await recordToolLog(toolName, "ok", "Created " + result.identifier);
    } else if (toolName === "update_issue_state") {
      result = await updateIssueState(args);
      await recordToolLog(toolName, "ok", result.issue.identifier + " -> " + result.newState);
    } else if (toolName === "add_comment") {
      result = await addComment(args);
      await recordToolLog(toolName, "ok", "Commented on " + result.identifier);
    } else if (toolName === "on_git_commit") {
      result = await onGitCommit(args);
      await recordToolLog(
        toolName,
        "ok",
        "IDs: " + (result.matchedIdentifiers.join(", ") || "none") + " (posted " + result.postedComments.length + ")",
      );
    } else if (toolName === "handle_webhook") {
      result = await handleWebhook(args);
      await recordToolLog(toolName, "ok", result.event.eventType + ":" + result.event.action);
    } else {
      throw new Error("Unsupported Linear tool: " + toolName);
    }
    await vibex.agent.respondTool({ callId, ok: true, result });
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    await recordToolLog(toolName, "error", message);
    try {
      await vibex.agent.respondTool({ callId, ok: false, error: message });
    } catch {
      // Ignore if host request already timed out
    }
  }
});

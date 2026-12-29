#!/usr/bin/env node
/**
 * Deterministic validator and Ed25519 signing/verification utilities for the
 * Vibex plugin registry (Node.js 22+, zero external dependencies).
 */

import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const PLUGIN_MANIFEST_SCHEMA_VERSION = "vibex-plugin.v1";
export const PLUGIN_CATALOG_SCHEMA_VERSION = "vibex-plugin-catalog.v1";
export const PLUGIN_ADVISORIES_SCHEMA_VERSION = "vibex-plugin-advisories.v1";
export const PLUGIN_REGISTRY_ENTRY_SCHEMA_VERSION = "vibex-plugin-registry-entry.v1";

export const PLUGIN_MAX_ARCHIVE_BYTES = 16 * 1024 * 1024;
export const PLUGIN_MAX_THEME_ARCHIVE_BYTES = 32 * 1024 * 1024;
export const PLUGIN_MAX_RELEASE_NOTES_CHARS = 4000;
export const PLUGIN_MAX_AGENT_TOOL_NAME_CHARS = 64;

const ALLOWED_CATEGORIES = new Set([
  "native_ui",
  "theme",
  "mcp_bundle",
  "bot_extension",
  "connector",
  "development",
  "data",
  "productivity",
  "other",
]);

const ALLOWED_TRUST_TIERS = new Set(["official", "verified", "community"]);
const ALLOWED_ADVISORY_SEVERITIES = new Set(["critical", "high", "moderate"]);

const SEMVER_RE =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

export function isPluginSegment(value, maxLen) {
  if (typeof value !== "string" || value.length === 0 || value.length > maxLen) {
    return false;
  }
  const parts = value.split("-");
  return parts.every(
    (part) => part.length > 0 && /^[a-z0-9]+$/.test(part),
  );
}

export function validatePluginId(id) {
  if (typeof id !== "string") {
    return { ok: false, error: "plugin id must be a string" };
  }
  const trimmed = id.trim();
  const dot = trimmed.indexOf(".");
  if (dot <= 0 || trimmed.indexOf(".", dot + 1) !== -1) {
    return { ok: false, error: `plugin id "${id}" must follow <publisher>.<slug>` };
  }
  const publisher = trimmed.slice(0, dot);
  const slug = trimmed.slice(dot + 1);
  if (!isPluginSegment(publisher, 32)) {
    return { ok: false, error: `publisher "${publisher}" must be lowercase kebab-case (<=32 chars)` };
  }
  if (!isPluginSegment(slug, 48)) {
    return { ok: false, error: `slug "${slug}" must be lowercase kebab-case (<=48 chars)` };
  }
  return { ok: true, publisher, slug };
}

export function isValidSemver(value) {
  return typeof value === "string" && SEMVER_RE.test(value);
}

export function parseSemver(value) {
  const m = typeof value === "string" ? SEMVER_RE.exec(value) : null;
  if (!m) return null;
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    prerelease: m[4] ? m[4].split(".") : [],
  };
}

export function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return String(a).localeCompare(String(b));
  for (const field of ["major", "minor", "patch"]) {
    if (pa[field] !== pb[field]) return pa[field] - pb[field];
  }
  if (pa.prerelease.length === 0 && pb.prerelease.length === 0) return 0;
  if (pa.prerelease.length === 0) return 1;
  if (pb.prerelease.length === 0) return -1;
  const len = Math.max(pa.prerelease.length, pb.prerelease.length);
  for (let i = 0; i < len; i += 1) {
    if (i >= pa.prerelease.length) return -1;
    if (i >= pb.prerelease.length) return 1;
    const ia = pa.prerelease[i];
    const ib = pb.prerelease[i];
    if (ia === ib) continue;
    const na = /^\d+$/.test(ia);
    const nb = /^\d+$/.test(ib);
    if (na && nb) return Number(ia) - Number(ib);
    if (na) return -1;
    if (nb) return 1;
    return ia < ib ? -1 : 1;
  }
  return 0;
}

/**
 * Evaluates a comma-separated SemVer comparator range (e.g. ">=1.0.0, <1.2.0",
 * "=1.0.0", "*") against a concrete version.
 */
export function versionMatchesRange(version, range) {
  if (!isValidSemver(version) || typeof range !== "string" || !range.trim()) {
    return false;
  }
  const clauses = range.split(",").map((c) => c.trim()).filter(Boolean);
  if (clauses.length === 0) return false;
  for (const clause of clauses) {
    if (clause === "*") continue;
    const match = /^(>=|<=|>|<|=)?\s*(.+)$/.exec(clause);
    if (!match) return false;
    const op = match[1] || "=";
    const target = match[2].trim();
    if (!isValidSemver(target)) return false;
    const cmp = compareSemver(version, target);
    if (op === "=" && cmp !== 0) return false;
    if (op === ">" && !(cmp > 0)) return false;
    if (op === ">=" && !(cmp >= 0)) return false;
    if (op === "<" && !(cmp < 0)) return false;
    if (op === "<=" && !(cmp <= 0)) return false;
  }
  return true;
}

function isNonPublicHost(hostname) {
  const lower = hostname.replace(/\.$/, "").toLowerCase();
  if (
    !lower ||
    lower === "localhost" ||
    lower.endsWith(".localhost") ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal")
  ) {
    return true;
  }
  const unbracketed =
    lower.startsWith("[") && lower.endsWith("]") ? lower.slice(1, -1) : lower;
  const ipType = net.isIP(unbracketed);
  if (ipType === 4) {
    const parts = unbracketed.split(".").map(Number);
    const [a, b] = parts;
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }
  if (ipType === 6) {
    return (
      unbracketed === "::" ||
      unbracketed === "::1" ||
      unbracketed.startsWith("fc") ||
      unbracketed.startsWith("fd") ||
      unbracketed.startsWith("fe80") ||
      unbracketed.startsWith("ff")
    );
  }
  return false;
}

export function isValidPublicHttpsUrl(raw) {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed || /[\x00-\x1f\x7f]/.test(trimmed)) return false;
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;
  return !isNonPublicHost(parsed.hostname);
}

export function isSafeRelativePath(rel) {
  if (typeof rel !== "string") return false;
  const trimmed = rel.trim();
  if (
    !trimmed ||
    trimmed.startsWith("/") ||
    trimmed.startsWith("\\") ||
    trimmed.includes("\\") ||
    /[\x00-\x1f\x7f]/.test(trimmed)
  ) {
    return false;
  }
  return trimmed
    .split("/")
    .every((segment) => segment.length > 0 && segment !== "." && segment !== "..");
}

export function validateManifest(manifest) {
  const errors = [];
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    return [{ code: "plugin_manifest_invalid", path: "", message: "manifest must be a JSON object" }];
  }
  if (manifest.schemaVersion !== PLUGIN_MANIFEST_SCHEMA_VERSION) {
    errors.push({
      code: "plugin_manifest_schema_unsupported",
      path: "schemaVersion",
      message: `expected schemaVersion "${PLUGIN_MANIFEST_SCHEMA_VERSION}"`,
    });
  }
  const idCheck = validatePluginId(manifest.id);
  if (!idCheck.ok) {
    errors.push({ code: "plugin_id_invalid", path: "id", message: idCheck.error });
  }
  if (!isPluginSegment(manifest.slug, 48)) {
    errors.push({
      code: "plugin_manifest_slug_invalid",
      path: "slug",
      message: "slug must be lowercase kebab-case (<=48 chars)",
    });
  } else if (idCheck.ok && idCheck.slug !== manifest.slug) {
    errors.push({
      code: "plugin_manifest_slug_mismatch",
      path: "slug",
      message: `slug "${manifest.slug}" must match id suffix "${idCheck.slug}"`,
    });
  }
  if (!isPluginSegment(manifest.publisher, 32)) {
    errors.push({
      code: "plugin_manifest_publisher_invalid",
      path: "publisher",
      message: "publisher must be lowercase kebab-case (<=32 chars)",
    });
  } else if (idCheck.ok && idCheck.publisher !== manifest.publisher) {
    errors.push({
      code: "plugin_manifest_publisher_mismatch",
      path: "publisher",
      message: `publisher "${manifest.publisher}" must match id prefix "${idCheck.publisher}"`,
    });
  }
  if (typeof manifest.name !== "string" || !manifest.name.trim() || [...manifest.name].length > 80) {
    errors.push({
      code: "plugin_manifest_name_invalid",
      path: "name",
      message: "name must be non-empty and at most 80 characters",
    });
  }
  if (
    typeof manifest.description !== "string" ||
    !manifest.description.trim() ||
    [...manifest.description].length > 240
  ) {
    errors.push({
      code: "plugin_manifest_description_invalid",
      path: "description",
      message: "description must be non-empty and at most 240 characters",
    });
  }
  if (!isValidSemver(manifest.version)) {
    errors.push({
      code: "plugin_manifest_version_invalid",
      path: "version",
      message: `version "${manifest.version}" is not valid SemVer`,
    });
  }
  if (!isValidSemver(manifest.minVibexVersion)) {
    errors.push({
      code: "plugin_manifest_min_vibex_version_invalid",
      path: "minVibexVersion",
      message: `minVibexVersion "${manifest.minVibexVersion}" is not valid SemVer`,
    });
  }
  if (manifest.nshRuntimeVersion != null && !isValidSemver(manifest.nshRuntimeVersion)) {
    errors.push({
      code: "plugin_manifest_nsh_version_invalid",
      path: "nshRuntimeVersion",
      message: `nshRuntimeVersion "${manifest.nshRuntimeVersion}" is not valid SemVer`,
    });
  }
  if (typeof manifest.license !== "string" || !manifest.license.trim()) {
    errors.push({
      code: "plugin_manifest_license_missing",
      path: "license",
      message: "license must declare an SPDX identifier",
    });
  }
  if (!ALLOWED_CATEGORIES.has(manifest.category)) {
    errors.push({
      code: "plugin_manifest_category_invalid",
      path: "category",
      message: `category "${manifest.category}" is invalid`,
    });
  }
  for (const field of ["icon", "iconLight", "iconDark"]) {
    if (manifest[field] != null && !isSafeRelativePath(manifest[field])) {
      errors.push({
        code: "plugin_manifest_icon_path_invalid",
        path: field,
        message: `${field} must be a safe relative package path`,
      });
    }
  }
  if (manifest.readmeLocales != null) {
    if (typeof manifest.readmeLocales !== "object" || Array.isArray(manifest.readmeLocales)) {
      errors.push({
        code: "plugin_manifest_readme_path_invalid",
        path: "readmeLocales",
        message: "readmeLocales must be an object mapping locale tags to relative paths",
      });
    } else {
      for (const [tag, relPath] of Object.entries(manifest.readmeLocales)) {
        if (!isSafeRelativePath(relPath)) {
          errors.push({
            code: "plugin_manifest_readme_path_invalid",
            path: `readmeLocales.${tag}`,
            message: `localized README path "${relPath}" must be a safe relative package path`,
          });
        }
      }
    }
  }
  if (manifest.screenshots != null) {
    if (!Array.isArray(manifest.screenshots)) {
      errors.push({
        code: "plugin_manifest_screenshot_path_invalid",
        path: "screenshots",
        message: "screenshots must be an array",
      });
    } else {
      if (manifest.screenshots.length > 8) {
        errors.push({
          code: "plugin_manifest_screenshots_limit",
          path: "screenshots",
          message: "at most 8 preview screenshots may be declared",
        });
      }
      for (const [idx, shot] of manifest.screenshots.entries()) {
        if (!shot || typeof shot !== "object" || !isSafeRelativePath(shot.path)) {
          errors.push({
            code: "plugin_manifest_screenshot_path_invalid",
            path: `screenshots[${idx}].path`,
            message: `screenshot path "${shot?.path}" must be a safe relative package path`,
          });
        }
      }
    }
  }
  if (manifest.homepage != null && !isValidPublicHttpsUrl(manifest.homepage)) {
    errors.push({
      code: "plugin_url_rejected",
      path: "homepage",
      message: "homepage must be a public https:// URL without credentials",
    });
  }
  if (manifest.repository != null && !isValidPublicHttpsUrl(manifest.repository)) {
    errors.push({
      code: "plugin_url_rejected",
      path: "repository",
      message: "repository must be a public https:// URL without credentials",
    });
  }

  const contributes = manifest.contributes || {};
  for (const view of contributes.views || []) {
    if (!isPluginSegment(view.id, 48)) {
      errors.push({
        code: "plugin_manifest_view_id_invalid",
        path: "contributes.views",
        message: `view id "${view.id}" must be lowercase kebab-case`,
      });
    }
    if (!isSafeRelativePath(view.entry)) {
      errors.push({
        code: "plugin_manifest_entry_path_invalid",
        path: "contributes.views",
        message: `view entry "${view.entry}" must be a safe relative path`,
      });
    }
    for (const field of ["icon", "iconLight", "iconDark"]) {
      if (view[field] != null && !isSafeRelativePath(view[field])) {
        errors.push({
          code: "plugin_manifest_icon_path_invalid",
          path: `contributes.views.${field}`,
          message: `view ${field} "${view[field]}" must be a safe relative package path`,
        });
      }
    }
  }
  for (const theme of contributes.themes || []) {
    if (!isSafeRelativePath(theme.path)) {
      errors.push({
        code: "plugin_theme_invalid",
        path: "contributes.themes",
        message: `theme path "${theme.path}" must be a safe relative path`,
      });
    }
    if (theme.wallpaper) {
      for (const wp of [theme.wallpaper.light, theme.wallpaper.dark].filter(Boolean)) {
        if (!isSafeRelativePath(wp)) {
          errors.push({
            code: "plugin_theme_invalid",
            path: "contributes.themes",
            message: `wallpaper path "${wp}" must be a safe relative path`,
          });
        }
      }
    }
  }
  for (const server of contributes.mcpServers || []) {
    if (typeof server.displayName !== "string" || !server.displayName.trim()) {
      errors.push({
        code: "plugin_manifest_mcp_display_name_missing",
        path: "contributes.mcpServers",
        message: `MCP server "${server.id}" requires a non-empty displayName`,
      });
    }
    if (server.transport === "stdio") {
      if (typeof server.command !== "string" || !server.command.trim()) {
        errors.push({
          code: "plugin_manifest_mcp_command_missing",
          path: "contributes.mcpServers",
          message: `stdio MCP server "${server.id}" requires a command`,
        });
      }
    } else if (server.transport === "http" || server.transport === "sse") {
      if (!isValidPublicHttpsUrl(server.url)) {
        errors.push({
          code: "plugin_url_rejected",
          path: "contributes.mcpServers",
          message: `remote MCP server "${server.id}" requires a public https:// URL`,
        });
      }
    } else {
      errors.push({
        code: "plugin_manifest_mcp_transport_invalid",
        path: "contributes.mcpServers",
        message: `MCP server "${server.id}" uses unsupported transport "${server.transport}"`,
      });
    }
    for (const field of ["env", "headers"]) {
      if (server[field] != null) {
        if (typeof server[field] !== "object" || Array.isArray(server[field])) {
          errors.push({
            code: "plugin_manifest_mcp_map_invalid",
            path: `contributes.mcpServers.${field}`,
            message: `MCP server "${server.id}" ${field} must be a string map`,
          });
        } else {
          for (const [k, v] of Object.entries(server[field])) {
            if (!k.trim() || typeof v !== "string") {
              errors.push({
                code: "plugin_manifest_mcp_map_invalid",
                path: `contributes.mcpServers.${field}.${k}`,
                message: `MCP server "${server.id}" ${field} entries must be non-empty string key/value pairs`,
              });
            }
          }
        }
      }
    }
  }
  if (contributes.oauth != null) {
    const oauth = contributes.oauth;
    if (typeof oauth !== "object" || Array.isArray(oauth)) {
      errors.push({
        code: "plugin_manifest_oauth_invalid",
        path: "contributes.oauth",
        message: "contributes.oauth must be an object",
      });
    } else {
      if (typeof oauth.providerName !== "string" || !oauth.providerName.trim()) {
        errors.push({
          code: "plugin_manifest_oauth_invalid",
          path: "contributes.oauth.providerName",
          message: "contributes.oauth.providerName must be non-empty",
        });
      }
      if (!isValidPublicHttpsUrl(oauth.authorizeUrl) || !isValidPublicHttpsUrl(oauth.tokenUrl)) {
        errors.push({
          code: "plugin_url_rejected",
          path: "contributes.oauth",
          message: "contributes.oauth authorizeUrl and tokenUrl must be public https:// URLs",
        });
      }
      if (oauth.tokenAuthMethod != null && !["body", "basic"].includes(oauth.tokenAuthMethod)) {
        errors.push({
          code: "plugin_manifest_oauth_invalid",
          path: "contributes.oauth.tokenAuthMethod",
          message: `unsupported tokenAuthMethod "${oauth.tokenAuthMethod}" (expected "body" or "basic")`,
        });
      }
    }
  }
  for (const cmd of contributes.commands || []) {
    if (!cmd || typeof cmd.id !== "string" || !cmd.id.trim() || typeof cmd.title !== "string" || !cmd.title.trim()) {
      errors.push({
        code: "plugin_manifest_command_invalid",
        path: "contributes.commands",
        message: "each command must declare non-empty id and title",
      });
    }
  }
  for (const menu of contributes.menus || []) {
    if (!menu || typeof menu.location !== "string" || !menu.location.trim() || typeof menu.command !== "string" || !menu.command.trim()) {
      errors.push({
        code: "plugin_manifest_menu_invalid",
        path: "contributes.menus",
        message: "each menu item must declare non-empty location and command",
      });
    }
  }
  for (const tool of contributes.agentTools || []) {
    if (
      typeof tool.name !== "string" ||
      tool.name.length === 0 ||
      tool.name.length > PLUGIN_MAX_AGENT_TOOL_NAME_CHARS ||
      !/^[A-Za-z0-9_-]+$/.test(tool.name)
    ) {
      errors.push({
        code: "plugin_manifest_tool_name_invalid",
        path: "contributes.agentTools",
        message: `agent tool name "${tool.name}" is invalid`,
      });
    }
  }
  for (const p of [
    ...(contributes.skills || []),
    ...(contributes.prompts || []),
    ...(contributes.hooks || []),
  ]) {
    if (!isSafeRelativePath(p)) {
      errors.push({
        code: "plugin_manifest_asset_path_invalid",
        path: "contributes",
        message: `contributed path "${p}" must be a safe relative path`,
      });
    }
  }
  if (contributes.backgroundEntry != null) {
    if (!isSafeRelativePath(contributes.backgroundEntry)) {
      errors.push({
        code: "plugin_manifest_entry_path_invalid",
        path: "contributes.backgroundEntry",
        message: `backgroundEntry "${contributes.backgroundEntry}" must be a safe relative path`,
      });
    } else if (contributes.backgroundEntry.endsWith(".nshc")) {
      errors.push({
        code: "plugin_bytecode_forbidden",
        path: "contributes.backgroundEntry",
        message: "raw QuickJS bytecode (.nshc) is forbidden; ship UTF-8 JS source (.js)",
      });
    }
  }
  const seenWebhookIds = new Set();
  for (const hook of contributes.webhooks || []) {
    if (!hook || !isPluginSegment(hook.id, 48)) {
      errors.push({
        code: "plugin_manifest_webhook_invalid",
        path: "contributes.webhooks",
        message: `webhook id "${hook?.id}" must be lowercase kebab-case`,
      });
    } else if (seenWebhookIds.has(hook.id)) {
      errors.push({
        code: "plugin_manifest_webhook_duplicate",
        path: "contributes.webhooks",
        message: `duplicate webhook id "${hook.id}"`,
      });
    } else {
      seenWebhookIds.add(hook.id);
    }
    if (typeof hook?.secretSetting !== "string" || !hook.secretSetting.trim()) {
      errors.push({
        code: "plugin_manifest_webhook_invalid",
        path: "contributes.webhooks",
        message: `webhook "${hook?.id}" requires non-empty secretSetting`,
      });
    }
    if (
      hook?.authKind != null &&
      !["hmac_sha256", "bearer_token", "static_header"].includes(hook.authKind)
    ) {
      errors.push({
        code: "plugin_manifest_webhook_invalid",
        path: "contributes.webhooks",
        message: `webhook "${hook.id}" has unsupported authKind "${hook.authKind}"`,
      });
    }
  }
  const seenScheduleIds = new Set();
  for (const sched of contributes.schedules || []) {
    if (!sched || !isPluginSegment(sched.id, 48)) {
      errors.push({
        code: "plugin_manifest_schedule_invalid",
        path: "contributes.schedules",
        message: `schedule id "${sched?.id}" must be lowercase kebab-case`,
      });
    } else if (seenScheduleIds.has(sched.id)) {
      errors.push({
        code: "plugin_manifest_schedule_duplicate",
        path: "contributes.schedules",
        message: `duplicate schedule id "${sched.id}"`,
      });
    } else {
      seenScheduleIds.add(sched.id);
    }
    if (typeof sched?.intervalSecs !== "number" || !Number.isInteger(sched.intervalSecs) || sched.intervalSecs < 60) {
      errors.push({
        code: "plugin_manifest_schedule_invalid",
        path: "contributes.schedules",
        message: `schedule "${sched?.id}" intervalSecs must be an integer >= 60`,
      });
    }
    if (typeof sched?.toolName !== "string" || !sched.toolName.trim()) {
      errors.push({
        code: "plugin_manifest_schedule_invalid",
        path: "contributes.schedules",
        message: `schedule "${sched?.id}" requires non-empty toolName`,
      });
    }
  }
  const seenImIds = new Set();
  for (const ch of contributes.imChannels || []) {
    if (!ch || !isPluginSegment(ch.id, 48)) {
      errors.push({
        code: "plugin_manifest_im_channel_invalid",
        path: "contributes.imChannels",
        message: `imChannel id "${ch?.id}" must be lowercase kebab-case`,
      });
    } else if (seenImIds.has(ch.id)) {
      errors.push({
        code: "plugin_manifest_im_channel_duplicate",
        path: "contributes.imChannels",
        message: `duplicate imChannel id "${ch.id}"`,
      });
    } else {
      seenImIds.add(ch.id);
    }
    if (typeof ch?.displayName !== "string" || !ch.displayName.trim()) {
      errors.push({
        code: "plugin_manifest_im_channel_invalid",
        path: "contributes.imChannels",
        message: `imChannel "${ch?.id}" requires displayName`,
      });
    }
    if (typeof ch?.outboundTool !== "string" || !ch.outboundTool.trim()) {
      errors.push({
        code: "plugin_manifest_im_channel_invalid",
        path: "contributes.imChannels",
        message: `imChannel "${ch?.id}" requires outboundTool`,
      });
    }
  }
  const declaredMcpIds = new Set((contributes.mcpServers || []).map((s) => s?.id).filter(Boolean));
  const seenCloudIds = new Set();
  for (const ca of contributes.cloudAssistants || []) {
    if (!ca || !isPluginSegment(ca.id, 48)) {
      errors.push({
        code: "plugin_manifest_cloud_assistant_invalid",
        path: "contributes.cloudAssistants",
        message: `cloudAssistant id "${ca?.id}" must be lowercase kebab-case`,
      });
    } else if (seenCloudIds.has(ca.id)) {
      errors.push({
        code: "plugin_manifest_cloud_assistant_duplicate",
        path: "contributes.cloudAssistants",
        message: `duplicate cloudAssistant id "${ca.id}"`,
      });
    } else {
      seenCloudIds.add(ca.id);
    }
    if (typeof ca?.displayName !== "string" || !ca.displayName.trim()) {
      errors.push({
        code: "plugin_manifest_cloud_assistant_invalid",
        path: "contributes.cloudAssistants",
        message: `cloudAssistant "${ca?.id}" requires non-empty displayName`,
      });
    }
    if (ca?.icon != null && !isSafeRelativePath(ca.icon)) {
      errors.push({
        code: "plugin_manifest_cloud_assistant_icon_invalid",
        path: "contributes.cloudAssistants",
        message: `cloudAssistant "${ca?.id}" icon "${ca.icon}" must be a safe relative path`,
      });
    }
    const auth = ca?.auth || {};
    if (!["api_key", "oauth_pkce", "oauth_device", "plugin_guided"].includes(auth.kind)) {
      errors.push({
        code: "plugin_manifest_cloud_assistant_auth_invalid",
        path: "contributes.cloudAssistants",
        message: `cloudAssistant "${ca?.id}" has unsupported auth.kind "${auth.kind}"`,
      });
    }
    if ((auth.kind === "oauth_pkce" || auth.kind === "oauth_device") && !contributes.oauth) {
      errors.push({
        code: "plugin_manifest_cloud_assistant_oauth_missing",
        path: "contributes.cloudAssistants",
        message: `cloudAssistant "${ca?.id}" uses OAuth but manifest does not declare contributes.oauth`,
      });
    }
    if (auth.accountHelpUrl != null && !isValidPublicHttpsUrl(auth.accountHelpUrl)) {
      errors.push({
        code: "plugin_manifest_cloud_assistant_url_invalid",
        path: "contributes.cloudAssistants",
        message: `cloudAssistant "${ca?.id}" accountHelpUrl must be a public https:// URL`,
      });
    }
    if (auth.serviceHomeUrl != null && !isValidPublicHttpsUrl(auth.serviceHomeUrl)) {
      errors.push({
        code: "plugin_manifest_cloud_assistant_url_invalid",
        path: "contributes.cloudAssistants",
        message: `cloudAssistant "${ca?.id}" serviceHomeUrl must be a public https:// URL`,
      });
    }
    const exec = ca?.execution || {};
    const runtime = exec.runtime || "plugin_tool";
    if (!["plugin_tool", "mcp_server"].includes(runtime)) {
      errors.push({
        code: "plugin_manifest_cloud_assistant_invalid",
        path: "contributes.cloudAssistants",
        message: `cloudAssistant "${ca?.id}" has unsupported execution.runtime "${runtime}"`,
      });
    }
    if (
      typeof exec.verifyAccountTool !== "string" ||
      !exec.verifyAccountTool.trim() ||
      typeof exec.readConversationTool !== "string" ||
      !exec.readConversationTool.trim() ||
      typeof exec.sendMessageTool !== "string" ||
      !exec.sendMessageTool.trim()
    ) {
      errors.push({
        code: "plugin_manifest_cloud_assistant_tools_missing",
        path: "contributes.cloudAssistants",
        message: `cloudAssistant "${ca?.id}" requires verifyAccountTool, readConversationTool, and sendMessageTool`,
      });
    }
    if (runtime === "mcp_server") {
      if (typeof exec.mcpServerId !== "string" || !declaredMcpIds.has(exec.mcpServerId.trim())) {
        errors.push({
          code: "plugin_manifest_cloud_assistant_mcp_missing",
          path: "contributes.cloudAssistants",
          message: `cloudAssistant "${ca?.id}" with runtime=mcp_server requires mcpServerId matching contributes.mcpServers`,
        });
      }
    }
  }
  const capabilities = manifest.capabilities || {};
  for (const listField of ["workspace", "git", "forge", "agent", "theme", "gateway"]) {
    if (capabilities[listField] != null) {
      if (
        !Array.isArray(capabilities[listField]) ||
        !capabilities[listField].every((s) => typeof s === "string" && s.trim().length > 0)
      ) {
        errors.push({
          code: "plugin_manifest_capability_invalid",
          path: `capabilities.${listField}`,
          message: `capabilities.${listField} must be an array of scope strings (e.g. ["read"])`,
        });
      }
    }
  }
  if ((contributes.gatewayFilters || []).length > 0) {
    const gatewayScopes = Array.isArray(capabilities.gateway)
      ? capabilities.gateway.map((s) => String(s).trim().toLowerCase())
      : [];
    if (!gatewayScopes.includes("filter")) {
      errors.push({
        code: "plugin_gateway_capability_missing",
        path: "capabilities.gateway",
        message: 'plugins declaring contributes.gatewayFilters must declare capabilities.gateway: ["filter"]',
      });
    }
    const seenFilterIds = new Set();
    for (const filter of contributes.gatewayFilters) {
      if (!filter || !isPluginSegment(filter.id, 48)) {
        errors.push({
          code: "plugin_manifest_gateway_filter_invalid",
          path: "contributes.gatewayFilters",
          message: `gatewayFilter id "${filter?.id}" must be lowercase kebab-case`,
        });
      } else if (seenFilterIds.has(filter.id)) {
        errors.push({
          code: "plugin_manifest_gateway_filter_duplicate",
          path: "contributes.gatewayFilters",
          message: `duplicate gatewayFilter id "${filter.id}"`,
        });
      } else {
        seenFilterIds.add(filter.id);
      }
      if (!isSafeRelativePath(filter?.wasm) || !filter.wasm.endsWith(".wasm")) {
        errors.push({
          code: "plugin_manifest_gateway_filter_invalid",
          path: "contributes.gatewayFilters",
          message: `gatewayFilter "${filter?.id}" wasm path must be a safe relative .wasm path`,
        });
      }
      if (
        !Array.isArray(filter?.phases) ||
        filter.phases.length === 0 ||
        !filter.phases.every((p) => p === "request" || p === "response")
      ) {
        errors.push({
          code: "plugin_manifest_gateway_filter_invalid",
          path: "contributes.gatewayFilters",
          message: `gatewayFilter "${filter?.id}" must declare phases ("request" | "response")`,
        });
      }
      if (
        filter?.maxFuel != null &&
        (typeof filter.maxFuel !== "number" ||
          !Number.isInteger(filter.maxFuel) ||
          filter.maxFuel < 1000 ||
          filter.maxFuel > 2_000_000)
      ) {
        errors.push({
          code: "plugin_manifest_gateway_filter_invalid",
          path: "contributes.gatewayFilters",
          message: `gatewayFilter "${filter.id}" maxFuel must be within 1000..=2000000`,
        });
      }
    }
  }
  return errors;
}

export function validateRegistryPointer(entry, expectedFilenameSlug = null) {
  const errors = [];
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
    return ["registry entry must be a JSON object"];
  }
  if (entry.schemaVersion !== PLUGIN_REGISTRY_ENTRY_SCHEMA_VERSION) {
    errors.push(`schemaVersion must be "${PLUGIN_REGISTRY_ENTRY_SCHEMA_VERSION}"`);
  }
  const idCheck = validatePluginId(entry.id);
  if (!idCheck.ok) {
    errors.push(idCheck.error);
  }
  if (!isPluginSegment(entry.slug, 48)) {
    errors.push("slug must be lowercase kebab-case (<=48 chars)");
  } else {
    if (idCheck.ok && idCheck.slug !== entry.slug) {
      errors.push(`slug "${entry.slug}" must match id suffix "${idCheck.slug}"`);
    }
    if (expectedFilenameSlug && entry.slug !== expectedFilenameSlug) {
      errors.push(`filename "${expectedFilenameSlug}.json" must match slug "${entry.slug}"`);
    }
  }
  if (
    typeof entry.repository !== "string" ||
    !/^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(entry.repository)
  ) {
    errors.push("repository must be a canonical https://github.com/<owner>/<repo> URL");
  }
  if (entry.path !== undefined && entry.path !== null) {
    if (
      typeof entry.path !== "string" ||
      entry.path.length === 0 ||
      entry.path.length > 200 ||
      entry.path !== entry.path.trim() ||
      !isSafeRelativePath(entry.path)
    ) {
      errors.push("path must be a safe relative subdirectory path without leading/trailing slashes (<=200 chars)");
    }
  }
  if (!ALLOWED_TRUST_TIERS.has(entry.trustTier)) {
    errors.push(`trustTier "${entry.trustTier}" must be official, verified, or community`);
  }
  return errors;
}

export function validateAdvisoriesFile(doc) {
  const errors = [];
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) {
    return ["advisories file must be a JSON object"];
  }
  if (doc.schemaVersion !== PLUGIN_ADVISORIES_SCHEMA_VERSION) {
    errors.push(`schemaVersion must be "${PLUGIN_ADVISORIES_SCHEMA_VERSION}"`);
  }
  if (!Array.isArray(doc.advisories)) {
    errors.push("advisories must be an array");
    return errors;
  }
  const seen = new Set();
  for (const adv of doc.advisories) {
    if (!adv || typeof adv !== "object") {
      errors.push("advisory item must be an object");
      continue;
    }
    if (typeof adv.advisoryId !== "string" || !adv.advisoryId.trim()) {
      errors.push("advisoryId is required");
    } else if (seen.has(adv.advisoryId)) {
      errors.push(`duplicate advisoryId "${adv.advisoryId}"`);
    } else {
      seen.add(adv.advisoryId);
    }
    const idCheck = validatePluginId(adv.pluginId);
    if (!idCheck.ok) {
      errors.push(`advisory "${adv.advisoryId}": ${idCheck.error}`);
    }
    if (typeof adv.affectedVersionRange !== "string" || !adv.affectedVersionRange.trim()) {
      errors.push(`advisory "${adv.advisoryId}": affectedVersionRange is required`);
    }
    if (!ALLOWED_ADVISORY_SEVERITIES.has(adv.severity)) {
      errors.push(`advisory "${adv.advisoryId}": invalid severity "${adv.severity}"`);
    }
    if (typeof adv.reason !== "string" || !adv.reason.trim()) {
      errors.push(`advisory "${adv.advisoryId}": reason is required`);
    }
    if (adv.referenceUrl != null && !isValidPublicHttpsUrl(adv.referenceUrl)) {
      errors.push(`advisory "${adv.advisoryId}": referenceUrl must be a public https:// URL`);
    }
  }
  return errors;
}

/**
 * Signs raw payload bytes with an Ed25519 private key (PKCS#8 PEM or 32-byte
 * raw seed base64) and returns the standard base64 64-byte signature string.
 */
export function signPayload(payloadBytes, privateKeyInput) {
  let keyObject;
  const trimmed = privateKeyInput.trim();
  if (trimmed.includes("BEGIN PRIVATE KEY")) {
    keyObject = crypto.createPrivateKey(trimmed);
  } else {
    const seed = Buffer.from(trimmed, "base64");
    if (seed.length !== 32) {
      throw new Error("Ed25519 private key must be PKCS#8 PEM or 32-byte base64 seed");
    }
    // PKCS#8 ASN.1 prefix for 32-byte Ed25519 private key
    const pkcs8Prefix = Buffer.from("302e020100300506032b657004220420", "hex");
    keyObject = crypto.createPrivateKey({
      key: Buffer.concat([pkcs8Prefix, seed]),
      format: "der",
      type: "pkcs8",
    });
  }
  const sig = crypto.sign(null, Buffer.from(payloadBytes), keyObject);
  return sig.toString("base64");
}

/**
 * Verifies a base64 Ed25519 signature over raw payload bytes against a 32-byte
 * raw base64 public key (or SPKI PEM).
 */
export function verifyPayloadSignature(payloadBytes, signatureB64, publicKeyInput) {
  const trimmed = publicKeyInput.trim();
  let keyObject;
  if (trimmed.includes("BEGIN PUBLIC KEY")) {
    keyObject = crypto.createPublicKey(trimmed);
  } else {
    const rawPub = Buffer.from(trimmed, "base64");
    if (rawPub.length !== 32) {
      throw new Error("Ed25519 public key must be SPKI PEM or 32-byte base64");
    }
    // SPKI ASN.1 prefix for 32-byte Ed25519 public key
    const spkiPrefix = Buffer.from("302a300506032b6570032100", "hex");
    keyObject = crypto.createPublicKey({
      key: Buffer.concat([spkiPrefix, rawPub]),
      format: "der",
      type: "spki",
    });
  }
  const sig = Buffer.from(signatureB64.trim(), "base64");
  return crypto.verify(null, Buffer.from(payloadBytes), keyObject, sig);
}

function checkRepository(repoRoot) {
  const allErrors = [];
  const advisoriesPath = path.join(repoRoot, "advisories.v1.json");
  if (!fs.existsSync(advisoriesPath)) {
    allErrors.push("missing advisories.v1.json");
  } else {
    const doc = JSON.parse(fs.readFileSync(advisoriesPath, "utf8"));
    for (const err of validateAdvisoriesFile(doc)) {
      allErrors.push(`advisories.v1.json: ${err}`);
    }
  }

  const registryDir = path.join(repoRoot, "registry");
  const seenIds = new Set();
  const seenSlugs = new Set();
  const seenTargets = new Set();
  if (fs.existsSync(registryDir)) {
    const files = fs
      .readdirSync(registryDir)
      .filter((name) => name.endsWith(".json") && name !== "schema.json")
      .sort();
    for (const file of files) {
      const expectedSlug = file.slice(0, -".json".length);
      const fullPath = path.join(registryDir, file);
      let entry;
      try {
        entry = JSON.parse(fs.readFileSync(fullPath, "utf8"));
      } catch (err) {
        allErrors.push(`registry/${file}: invalid JSON (${err.message})`);
        continue;
      }
      for (const err of validateRegistryPointer(entry, expectedSlug)) {
        allErrors.push(`registry/${file}: ${err}`);
      }
      if (entry?.id) {
        if (seenIds.has(entry.id)) {
          allErrors.push(`registry/${file}: duplicate plugin id "${entry.id}"`);
        }
        seenIds.add(entry.id);
      }
      if (entry?.slug) {
        if (seenSlugs.has(entry.slug)) {
          allErrors.push(`registry/${file}: duplicate plugin slug "${entry.slug}"`);
        }
        seenSlugs.add(entry.slug);
      }
      if (typeof entry?.repository === "string") {
        const targetKey = `${entry.repository.toLowerCase()}#${entry.path || ""}`;
        if (seenTargets.has(targetKey)) {
          allErrors.push(
            `registry/${file}: duplicate repository target "${entry.repository}"${entry.path ? ` (path "${entry.path}")` : ""}`,
          );
        }
        seenTargets.add(targetKey);
      }
      if (
        typeof entry?.repository === "string" &&
        entry.repository.toLowerCase() === "https://github.com/vibex-ai/vibex-plugins" &&
        typeof entry?.path === "string" &&
        isSafeRelativePath(entry.path)
      ) {
        const localManifestPath = path.join(repoRoot, entry.path, "vibex-plugin.json");
        if (!fs.existsSync(localManifestPath)) {
          allErrors.push(
            `registry/${file}: monorepo plugin manifest not found at "${entry.path}/vibex-plugin.json"`,
          );
        } else {
          try {
            const manifest = JSON.parse(fs.readFileSync(localManifestPath, "utf8"));
            for (const err of validateManifest(manifest)) {
              allErrors.push(`${entry.path}/vibex-plugin.json: [${err.code}] ${err.message}`);
            }
            if (manifest.id !== entry.id) {
              allErrors.push(
                `registry/${file}: id "${entry.id}" does not match ${entry.path}/vibex-plugin.json id "${manifest.id}"`,
              );
            }
            if (manifest.slug !== entry.slug) {
              allErrors.push(
                `registry/${file}: slug "${entry.slug}" does not match ${entry.path}/vibex-plugin.json slug "${manifest.slug}"`,
              );
            }
            // Verify referenced monorepo files exist and Wasm filters validate cleanly.
            const pluginDir = path.join(repoRoot, entry.path);
            const contrib = manifest.contributes || {};
            const requiredRelPaths = [
              manifest.icon,
              manifest.iconLight,
              manifest.iconDark,
              contrib.backgroundEntry,
              ...(contrib.views || []).map((v) => v.entry),
              ...(contrib.themes || []).map((t) => t.path),
              ...(contrib.skills || []),
              ...(contrib.prompts || []),
              ...(contrib.hooks || []),
              ...(contrib.gatewayFilters || []).map((f) => f.wasm),
              ...(contrib.cloudAssistants || []).map((ca) => ca.icon),
              ...(contrib.mcpServers || []).flatMap((srv) =>
                (srv.args || [])
                  .filter((a) => typeof a === "string" && a.startsWith("${pluginDir}/"))
                  .map((a) => a.slice("${pluginDir}/".length)),
              ),
              ...Object.values(manifest.readmeLocales || {}),
            ].filter(Boolean);
            for (const rel of requiredRelPaths) {
              if (isSafeRelativePath(rel) && !fs.existsSync(path.join(pluginDir, rel))) {
                allErrors.push(`${entry.path}/vibex-plugin.json: referenced file "${rel}" does not exist`);
              }
            }
            for (const filter of contrib.gatewayFilters || []) {
              if (!isSafeRelativePath(filter.wasm)) continue;
              const wasmFull = path.join(pluginDir, filter.wasm);
              if (fs.existsSync(wasmFull)) {
                const wasmBytes = fs.readFileSync(wasmFull);
                if (!WebAssembly.validate(wasmBytes)) {
                  allErrors.push(`${entry.path}/${filter.wasm}: invalid WebAssembly binary`);
                }
              }
            }
          } catch (err) {
            allErrors.push(`${entry.path}/vibex-plugin.json: invalid JSON (${err.message})`);
          }
        }
      }
    }
  }
  return allErrors;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  if (args.includes("--manifest")) {
    const idx = args.indexOf("--manifest");
    const target = args[idx + 1];
    if (!target) {
      console.error("Usage: node scripts/plugin-check.mjs --manifest <path>");
      process.exit(2);
    }
    const manifest = JSON.parse(fs.readFileSync(target, "utf8"));
    const errors = validateManifest(manifest);
    if (errors.length > 0) {
      for (const e of errors) console.error(`[${e.code}] ${e.path}: ${e.message}`);
      process.exit(1);
    }
    console.log(`OK: ${target}`);
  } else {
    const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
    const errors = checkRepository(repoRoot);
    if (errors.length > 0) {
      for (const e of errors) console.error(`ERROR: ${e}`);
      process.exit(1);
    }
    console.log("OK: registry pointers and advisories.v1.json passed validation.");
  }
}

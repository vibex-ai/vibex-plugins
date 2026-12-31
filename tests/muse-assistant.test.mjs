import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  ChoiceCacheStore,
  MusedAcpStreamClient,
  PLUGIN_VERSION,
  StreamAliasStore,
  buildLiveTurnReadPayload,
  extractAcpPromptSuggestions,
  extractWidgetChoices,
  formatPickCard,
  normalizeMuseEvents,
  renderAssistantWidgetText,
} from "../official/muse-assistant/mcp/server.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("muse-assistant choice widgets", () => {
  it("keeps PLUGIN_VERSION aligned with vibex-plugin.json", async () => {
    const manifestPath = path.join(REPO_ROOT, "official", "muse-assistant", "vibex-plugin.json");
    const manifest = JSON.parse(await fs.readFile(manifestPath, "utf8"));
    assert.equal(PLUGIN_VERSION, manifest.version);
    assert.equal(manifest.version, "0.1.4");
  });

  describe("extractWidgetChoices", () => {
    it("extracts UUID widget-* and w_* IDs from nested objects, embed_token, options, and choices", () => {
      const uuid = "widget-550e8400-e29b-41d4-a716-446655440000";
      const payload = {
        widgets: [
          {
            widget_id: uuid,
            options: [
              "Keep current layout",
              { label: "Switch to compact cards" },
              { text: "Use dense list" },
              { title: "Preview both" },
              { name: "Ask again later" },
              { value: "Cancel" },
            ],
          },
          {
            embed_token: "[[hatch_widget:w_deploy_mode_1]]",
            choices: [
              { label: "Canary rollout", value: "canary" },
              { label: "Full rollout", value: "full" },
            ],
          },
        ],
      };

      const found = extractWidgetChoices(payload);
      assert.deepEqual(found.get(uuid), [
        "Keep current layout",
        "Switch to compact cards",
        "Use dense list",
        "Preview both",
        "Ask again later",
        "Cancel",
      ]);
      assert.deepEqual(found.get("w_deploy_mode_1"), ["Canary rollout", "Full rollout"]);
    });

    it("extracts widget choices from JSON-encoded strings and map-keyed widgets", () => {
      const uuid = "widget-12345678-1234-1234-1234-123456789abc";
      const payload = {
        metadata: JSON.stringify({
          presentation: JSON.stringify({
            widgets: {
              [uuid]: {
                options: ["Alpha", "Beta"],
              },
            },
          }),
        }),
        extra: JSON.stringify({
          token: "w_short99",
          data: { choices: [{ text: "Continue" }, { value: "Stop" }] },
        }),
      };

      const found = extractWidgetChoices(payload);
      assert.deepEqual(found.get(uuid), ["Alpha", "Beta"]);
      assert.deepEqual(found.get("w_short99"), ["Continue", "Stop"]);
    });

    it("maps unnamed option/choice widgets to fallback key '' and ignores unrelated options arrays", () => {
      const payload = {
        config: {
          type: "transport",
          options: ["gzip", "deflate"],
        },
        presentation: {
          kind: "choice_selector",
          choices: ["Proceed", "Abort"],
        },
      };

      const found = extractWidgetChoices(payload);
      assert.equal(found.size, 1);
      assert.deepEqual(found.get(""), ["Proceed", "Abort"]);
    });

    it("respects the maximum recursion depth of 8 without throwing", () => {
      let deep = {
        widget_id: "w_too_deep",
        options: ["Unreachable"],
      };
      for (let i = 0; i < 10; i += 1) {
        deep = { nested: deep };
      }
      const found = extractWidgetChoices(deep);
      assert.equal(found.has("w_too_deep"), false);
    });
  });

  describe("formatPickCard", () => {
    it("formats exact vibex-card pick Markdown, escaping pipes, collapsing newlines, and deduplicating", () => {
      const card = formatPickCard([
        "Option A | Fast",
        "Option B\nwith\tnewlines",
        "Option A | Fast",
        "Trailing pipe|",
        "   ",
      ]);

      assert.equal(
        card,
        [
          "```vibex-card pick",
          "| Option |",
          "| --- |",
          "| Option A \\| Fast |",
          "| Option B with newlines |",
          "| Trailing pipe\\| |",
          "```",
        ].join("\n"),
      );
    });

    it("widens the fence when an option contains triple backticks", () => {
      const card = formatPickCard(["Run ```npm test```", "Skip"]);
      assert.ok(card.startsWith("````vibex-card pick\n"));
      assert.ok(card.endsWith("\n````"));
    });

    it("returns empty string for empty or non-string options and caps at 20 items", () => {
      assert.equal(formatPickCard([]), "");
      assert.equal(formatPickCard(["", "   ", null]), "");

      const many = Array.from({ length: 30 }, (_, i) => `Choice ${i + 1}`);
      const card = formatPickCard(many);
      const rows = card.split("\n").filter((l) => l.startsWith("| Choice "));
      assert.equal(rows.length, 20);
      assert.equal(rows[0], "| Choice 1 |");
      assert.equal(rows[19], "| Choice 20 |");
    });
  });

  describe("normalizeMuseEvents", () => {
    it("replaces own-line [[hatch_widget:...]] using widget definitions in the same event", () => {
      const uuid = "widget-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
      const { messages } = normalizeMuseEvents(
        [
          {
            seq: 1,
            event_name: "message.assistant",
            payload: {
              message_id: "m-1",
              role: "assistant",
              display_text: `Which environment should I deploy to?\n[[hatch_widget:${uuid}]]`,
              widgets: [
                {
                  widget_id: uuid,
                  options: [{ label: "Staging" }, { label: "Production | US" }],
                },
              ],
            },
          },
        ],
        { applyAliases: false, choiceCache: null },
      );

      assert.equal(messages.length, 1);
      assert.equal(messages[0].kind, "assistant");
      assert.equal(
        messages[0].text,
        [
          "Which environment should I deploy to?",
          "",
          "```vibex-card pick",
          "| Option |",
          "| --- |",
          "| Staging |",
          "| Production \\| US |",
          "```",
        ].join("\n"),
      );
    });

    it("resolves widget definitions carried in a preceding delta.presentation event without emitting a bogus bubble", () => {
      const uuid = "widget-11111111-2222-3333-4444-555555555555";
      const { messages } = normalizeMuseEvents(
        [
          {
            seq: 10,
            event_name: "delta.presentation",
            payload: {
              widgets: [
                {
                  embed_token: `[[hatch_widget:${uuid}]]`,
                  options: ["Generate report", "Export CSV"],
                },
              ],
            },
          },
          {
            seq: 11,
            event_name: "message.assistant",
            payload: {
              message_id: "m-11",
              role: "assistant",
              display_text: `Ready for the next step:\n[[hatch_widget:${uuid}]]`,
            },
          },
        ],
        { applyAliases: false, choiceCache: null },
      );

      assert.equal(messages.length, 1);
      assert.equal(messages[0].remoteMessageId, "m-11");
      assert.ok(messages[0].text.includes("```vibex-card pick"));
      assert.ok(messages[0].text.includes("| Generate report |"));
      assert.ok(messages[0].text.includes("| Export CSV |"));
      assert.ok(!messages[0].text.includes("[[hatch_widget:"));
    });

    it("renders widget-only assistant messages as pick cards", () => {
      const { messages } = normalizeMuseEvents(
        [
          {
            seq: 1,
            event_name: "message.assistant",
            payload: {
              message_id: "m-widget-only",
              role: "assistant",
              display_text: "[[hatch_widget:w_only_1]]",
              widgets: [{ id: "w_only_1", choices: ["Yes", "No"] }],
            },
          },
        ],
        { applyAliases: false, choiceCache: null },
      );

      assert.equal(messages.length, 1);
      assert.equal(
        messages[0].text,
        ["```vibex-card pick", "| Option |", "| --- |", "| Yes |", "| No |", "```"].join("\n"),
      );
    });

    it("strips unresolved [[hatch_widget:...]] cleanly and omits empty widget-only bubbles", () => {
      const events = [
        {
          seq: 1,
          event_name: "message.assistant",
          payload: {
            message_id: "m-prose",
            role: "assistant",
            display_text: "Done!\n\n[[hatch_widget:widget-deadbeef-0000-0000-0000-000000000000]]\n",
          },
        },
        {
          seq: 2,
          event_name: "message.assistant",
          payload: {
            message_id: "m-empty-widget",
            role: "assistant",
            display_text: "[[hatch_widget:w_orphan]]",
          },
        },
      ];

      const { messages } = normalizeMuseEvents(events, { applyAliases: false, choiceCache: null });
      assert.equal(messages.length, 1);
      assert.equal(messages[0].remoteMessageId, "m-prose");
      assert.equal(messages[0].text, "Done!");
      assert.ok(!messages[0].text.includes("[[hatch_widget:"));

      // Reconciliation mode retains unresolved widget-only messages so live suggestions can be bound.
      const reconcile = normalizeMuseEvents(events, {
        applyAliases: false,
        choiceCache: null,
        includeUnresolvedWidgetMessages: true,
      });
      assert.equal(reconcile.messages.length, 2);
      assert.equal(reconcile.messages[1].rawRemoteMessageId, "m-empty-widget");
    });

    it("isolates turns so turn 1 widget choices never bleed into turn 2", () => {
      const { messages } = normalizeMuseEvents(
        [
          {
            seq: 1,
            event_name: "delta.presentation",
            payload: {
              kind: "option_picker",
              options: ["Turn 1 Option A", "Turn 1 Option B"],
            },
          },
          {
            seq: 2,
            event_name: "message.assistant",
            payload: {
              message_id: "m-t1",
              role: "assistant",
              display_text: "Turn 1:\n[[hatch_widget:w_turn1]]",
            },
          },
          {
            seq: 3,
            event_name: "message.user",
            payload: {
              message_id: "u-t2",
              role: "user",
              display_text: "Turn 1 Option A",
            },
          },
          {
            seq: 4,
            event_name: "message.assistant",
            payload: {
              message_id: "m-t2",
              role: "assistant",
              display_text: "Turn 2:\n[[hatch_widget:w_turn2_missing]]",
            },
          },
        ],
        { applyAliases: false, choiceCache: null },
      );

      assert.equal(messages.length, 3);
      assert.ok(messages[0].text.includes("| Turn 1 Option A |"));
      assert.equal(messages[1].kind, "user");
      assert.equal(messages[2].text, "Turn 2:");
      assert.ok(!messages[2].text.includes("Turn 1 Option A"));
      assert.ok(!messages[2].text.includes("[[hatch_widget:"));
    });

    it("recovers choices from cached live suggestions across history polls even when history omits widgets or tokens", async () => {
      const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "muse-choice-test-"));
      try {
        const aliasStore = new StreamAliasStore(path.join(tmpDir, "stream-aliases.json"));
        const cacheStore = new ChoiceCacheStore(path.join(tmpDir, "widget-choices.json"));

        await aliasStore.bind("remote-msg-42", "live-assistant-abc");
        await cacheStore.setMany(["live-assistant-abc", "remote-msg-42"], [
          "Approve plan",
          "Revise scope",
        ]);

        // Reload in fresh instances to verify disk persistence.
        const reloadedAliases = new StreamAliasStore(path.join(tmpDir, "stream-aliases.json"));
        const reloadedCache = new ChoiceCacheStore(path.join(tmpDir, "widget-choices.json"));
        await Promise.all([reloadedAliases.ensureLoaded(), reloadedCache.ensureLoaded()]);

        // Case A: history stripped the token completely.
        const strippedRes = normalizeMuseEvents(
          [
            {
              seq: 42,
              event_name: "message.assistant",
              payload: {
                message_id: "remote-msg-42",
                role: "assistant",
                display_text: "How would you like to proceed?",
              },
            },
          ],
          { applyAliases: true, aliasStore: reloadedAliases, choiceCache: reloadedCache },
        );

        assert.equal(strippedRes.messages.length, 1);
        assert.equal(strippedRes.messages[0].remoteMessageId, "live-assistant-abc");
        assert.equal(
          strippedRes.messages[0].text,
          [
            "How would you like to proceed?",
            "",
            "```vibex-card pick",
            "| Option |",
            "| --- |",
            "| Approve plan |",
            "| Revise scope |",
            "```",
          ].join("\n"),
        );

        // Case B: history still has raw [[hatch_widget:...]] token without definitions.
        const tokenRes = normalizeMuseEvents(
          [
            {
              seq: 42,
              event_name: "message.assistant",
              payload: {
                message_id: "remote-msg-42",
                role: "assistant",
                display_text: "[[hatch_widget:w_omitted]]",
              },
            },
          ],
          { applyAliases: true, aliasStore: reloadedAliases, choiceCache: reloadedCache },
        );

        assert.equal(tokenRes.messages.length, 1);
        assert.equal(
          tokenRes.messages[0].text,
          [
            "```vibex-card pick",
            "| Option |",
            "| --- |",
            "| Approve plan |",
            "| Revise scope |",
            "```",
          ].join("\n"),
        );
      } finally {
        await fs.rm(tmpDir, { recursive: true, force: true });
      }
    });

    it("does not duplicate vibex-card pick or touch tokens inside fenced code blocks", () => {
      const alreadyRendered = renderAssistantWidgetText(
        "Pick one:\n\n```vibex-card pick\n| Option |\n| --- |\n| Yes |\n```",
        new Map(),
        ["Yes", "No"],
      );
      assert.equal(
        alreadyRendered.text.match(/```vibex-card pick/g)?.length,
        1,
      );

      const codeSample = renderAssistantWidgetText(
        "Example syntax:\n```text\n[[hatch_widget:widget-example]]\n```",
        new Map(),
        [],
      );
      assert.ok(codeSample.text.includes("[[hatch_widget:widget-example]]"));
    });
  });

  describe("ACP prompt_suggestions_update streaming", () => {
    it("extracts deduplicated labels from ACP prompt_suggestions_update payloads", () => {
      const labels = extractAcpPromptSuggestions([
        { prompt: [{ type: "text", text: "Deploy to staging" }] },
        { prompt: [{ type: "text", text: "Deploy" }, { type: "text", text: "to staging" }] },
        { label: "Run tests first" },
        { text: "Cancel | abort" },
        "Plain string choice",
      ]);
      assert.deepEqual(labels, [
        "Deploy to staging",
        "Run tests first",
        "Cancel | abort",
        "Plain string choice",
      ]);
    });

    it("handles prompt_suggestions_update with prose in live turns", () => {
      const acp = new MusedAcpStreamClient();
      const turn = {
        turnId: "t-1",
        convId: "main",
        museSessionId: "sess-1",
        baselineSeq: 0,
        assistantMessageId: "live-assistant-t-1",
        thoughtMessageId: "live-thought-t-1",
        assistantText: "",
        thoughtText: "",
        suggestions: [],
        steps: new Map(),
        pendingApprovals: new Map(),
        startedAtMs: 1000,
        updatedAtMs: 1000,
        sawStreamingOutput: false,
        done: false,
        error: null,
      };
      acp.liveTurns.set("main", turn);
      acp.convByMuseSession.set("sess-1", "main");

      acp.handleSessionUpdate({
        sessionId: "sess-1",
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "Choose a branch strategy:" },
        },
      });
      acp.handleSessionUpdate({
        sessionId: "sess-1",
        update: {
          sessionUpdate: "prompt_suggestions_update",
          suggestions: [
            { prompt: [{ type: "text", text: "Rebase on main" }] },
            { prompt: [{ type: "text", text: "Merge main" }] },
          ],
        },
      });

      assert.equal(turn.sawStreamingOutput, true);
      assert.deepEqual(turn.suggestions, ["Rebase on main", "Merge main"]);

      const payload = buildLiveTurnReadPayload(turn);
      assert.equal(payload.working, true);
      assert.equal(payload.messages.length, 1);
      assert.equal(payload.messages[0].kind, "assistant");
      assert.equal(payload.messages[0].remoteMessageId, "live-assistant-t-1");
      assert.equal(
        payload.messages[0].text,
        [
          "Choose a branch strategy:",
          "",
          "```vibex-card pick",
          "| Option |",
          "| --- |",
          "| Rebase on main |",
          "| Merge main |",
          "```",
        ].join("\n"),
      );
    });

    it("emits an assistant message for widget-only live turns (empty assistantText + suggestions)", () => {
      const acp = new MusedAcpStreamClient();
      const turn = {
        turnId: "t-2",
        convId: "main",
        museSessionId: "sess-2",
        baselineSeq: 0,
        assistantMessageId: "live-assistant-t-2",
        thoughtMessageId: "live-thought-t-2",
        assistantText: "",
        thoughtText: "",
        suggestions: [],
        steps: new Map(),
        pendingApprovals: new Map(),
        startedAtMs: 2000,
        updatedAtMs: 2000,
        sawStreamingOutput: false,
        done: false,
        error: null,
      };
      acp.liveTurns.set("main", turn);
      acp.convByMuseSession.set("sess-2", "main");

      acp.handleSessionUpdate({
        sessionId: "sess-2",
        update: {
          sessionUpdate: "promptSuggestionsUpdate",
          suggestions: [{ label: "Confirm" }, { label: "Decline" }],
        },
      });

      assert.equal(turn.sawStreamingOutput, true);
      assert.ok(turn.updatedAtMs >= 2000);

      const payload = buildLiveTurnReadPayload(turn);
      assert.equal(payload.messages.length, 1);
      assert.equal(payload.messages[0].kind, "assistant");
      assert.equal(
        payload.messages[0].text,
        [
          "```vibex-card pick",
          "| Option |",
          "| --- |",
          "| Confirm |",
          "| Decline |",
          "```",
        ].join("\n"),
      );
    });
  });
});

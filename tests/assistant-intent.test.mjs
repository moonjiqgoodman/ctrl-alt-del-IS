import assert from "node:assert/strict";
import { test } from "node:test";

import { buildExampleGroups } from "../src/features/assistant/examples.ts";
import { parseIntent } from "../src/features/assistant/intent.ts";

test("every built-in example maps to the intended tool", () => {
  const expected = [
    ["tool_status", "inventory_summary", "tools_by_status"],
    ["dispatch_status", "dispatch_status"],
    ["site_status", "site_status"],
    ["recent_activity", "recent_activity"],
  ];
  const actual = buildExampleGroups().map((group) => group.questions.map((q) => parseIntent(q).tool));
  assert.deepEqual(actual, expected);
});

test("typed questions", () => {
  const cases = [
    ["status of tl-1", { tool: "tool_status", query: "TL-001", bare: false }],
    ["where is TOOL-4", { tool: "tool_status", query: "TOOL-4", bare: false }],
    ["where is the drill",{ tool: "tool_status", query: "drill", bare: false }],
    ["Who has the multimeter?", { tool: "tool_status", query: "multimeter", bare: false }],
    ["is the ladder available", { tool: "tool_status", query: "ladder", bare: false }],
    ["asdf qwerty", { tool: "tool_status", query: "asdf qwerty", bare: true }],
    ["stock summary", { tool: "inventory_summary", focus: "all" }],
    ["which tools are missing", { tool: "tools_by_status", group: "missing" }],
    ["tools in maintenance", { tool: "tools_by_status", group: "maintenance" }],
    ["what is out", { tool: "tools_by_status", group: "out" }],
    ["out 2026 2", { tool: "dispatch_status", code: "OUT-2026-002", filter: "all" }],
    ["active dispatches", { tool: "dispatch_status", code: null, filter: "active" }],
    ["incomplete sites", { tool: "site_status", query: "", filter: "incomplete" }],
    ["show all sites", { tool: "site_status", query: "", filter: "all" }],
    ["Is Penang complete?", { tool: "site_status", query: "penang", filter: "all" }],
    ["history of the drill", { tool: "recent_activity", query: "drill" }],
    ["hello", { tool: "help", reason: "greeting" }],
    ["???", { tool: "help", reason: "unknown" }],
  ];
  for (const [question, intent] of cases) {
    assert.deepEqual(parseIntent(question), intent, question);
  }
});

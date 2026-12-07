import assert from "node:assert/strict";
import { test } from "node:test";

import { understand } from "../src/features/assistant/ilmu.ts";

const KEY = "test-key";

function fakeFetch(body, status = 200, seen = []) {
  return async (url, init) => {
    seen.push({ url, init });
    return new Response(JSON.stringify(body), { status });
  };
}

function toolCall(name, args) {
  const raw = typeof args === "string" ? args : JSON.stringify(args);
  return { choices: [{ message: { tool_calls: [{ function: { name, arguments: raw } }] } }] };
}

test("a tool call becomes an intent, and the key goes only to ILMU", async () => {
  const seen = [];
  const fetch = fakeFetch(toolCall("tool_status", { query: "tl 4" }), 200, seen);
  const intent = await understand("got the ladder?", { apiKey: KEY, fetch });
  assert.deepEqual(intent, { tool: "tool_status", query: "TL-004", bare: false });
  assert.equal(seen[0].url, "https://api.ilmu.ai/v1/chat/completions");
  assert.equal(seen[0].init.headers.Authorization, `Bearer ${KEY}`);
  const sent = JSON.parse(seen[0].init.body);
  assert.equal(sent.model, "ilmu-mini-v3.3");
  assert.deepEqual(sent.messages[1], { role: "user", content: "got the ladder?" });
});

test("arguments are normalised and unexpected values ignored", async () => {
  const ask = (name, args) => understand("q", { apiKey: KEY, fetch: fakeFetch(toolCall(name, args)) });
  assert.deepEqual(await ask("dispatch_status", { code: "out-2026-2", filter: "bogus" }), {
    tool: "dispatch_status",
    code: "OUT-2026-002",
    filter: "all",
  });
  assert.deepEqual(await ask("site_status", { query: "Penang", filter: "incomplete" }), {
    tool: "site_status",
    query: "penang",
    filter: "all",
  });
  const long = await ask("recent_activity", { query: "x".repeat(500) });
  assert.equal(long.query.length, 100);
});

test("every failure returns null so the rules take over", async () => {
  const run = (fetch, apiKey = KEY) => understand("q", { apiKey, fetch, timeoutMs: 20 });
  const never = () => {
    throw new Error("must not be called");
  };
  assert.equal(await run(never, ""), null);
  assert.equal(await run(never, "   "), null);
  assert.equal(await run(fakeFetch({ error: { code: "invalid_api_key" } }, 401)), null);
  assert.equal(await run(fakeFetch({ error: { code: "rate_limit" } }, 429)), null);
  assert.equal(await run(fakeFetch({ choices: [{ message: { content: "hello" } }] })), null);
  assert.equal(await run(fakeFetch(toolCall("tool_status", "not json"))), null);
  assert.equal(await run(fakeFetch(toolCall("delete_everything", {}))), null);
  assert.equal(await run(fakeFetch(toolCall("tools_by_status", { group: "nope" }))), null);
  const hang = (_url, init) =>
    new Promise((_resolve, reject) => {
      const keepAlive = setTimeout(() => {}, 1000);
      init.signal.addEventListener("abort", () => {
        clearTimeout(keepAlive);
        reject(init.signal.reason);
      });
    });
  assert.equal(await run(hang), null);
});

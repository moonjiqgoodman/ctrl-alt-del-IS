// Asks ILMU which lookup a question needs. Only the question is sent, never database rows.
// Server only. No value imports, so the unit test can load this file directly.
import type { Intent } from "./intent";

// Fixed on purpose: the API key can only ever be sent to this address.
const ENDPOINT = "https://api.ilmu.ai/v1/chat/completions";
export const DEFAULT_MODEL = "ilmu-mini-v3.3";

const SYSTEM_PROMPT =
  "You route questions for a tool inventory system used by field technicians. " +
  "Call exactly one function that best answers the question. Do not answer in text. " +
  "Tool codes look like TL-001 and dispatch codes like OUT-2026-001. " +
  "Use short English search words for names, for example 'ladder' or 'drill'. " +
  "If the question is not about tools, dispatches, sites or activity, call help.";

function fn(name: string, description: string, properties: Record<string, unknown> = {}, required: string[] = []) {
  return {
    type: "function",
    function: { name, description, parameters: { type: "object", properties, required } },
  };
}

const text = (description: string) => ({ type: "string", description });
const oneOf = (values: string[]) => ({ type: "string", enum: values });

const TOOLS = [
  fn(
    "tool_status",
    "Status, location and holder of one specific tool or kind of tool, including whether it is free to take",
    { query: text("Tool code or short tool name") },
    ["query"],
  ),
  fn("inventory_summary", "Overall stock totals, or the list of everything available", {
    focus: oneOf(["all", "available"]),
  }),
  fn(
    "tools_by_status",
    "All tools that are out, missing, in maintenance or damaged",
    { group: oneOf(["out", "missing", "maintenance", "damaged"]) },
    ["group"],
  ),
  fn("dispatch_status", "Outstation dispatches (trips), one by code or a list", {
    code: text("Dispatch code, only if the user gave one"),
    filter: oneOf(["all", "active", "overdue"]),
  }),
  fn("site_status", "Whether job sites are complete, and their problems", {
    query: text("Site or town name, empty for all sites"),
    filter: oneOf(["all", "complete", "incomplete"]),
  }),
  fn("recent_activity", "Latest history of check-outs and returns", {
    query: text("Tool code or name, empty for all tools"),
  }),
  fn("help", "Greetings, thanks, and anything unrelated to the inventory", {
    reason: oneOf(["greeting", "unknown"]),
  }),
];

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.find((item) => item === value) ?? fallback;
}

// Model output is treated like user input: trimmed, capped and normalised.
function clean(value: unknown): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim().slice(0, 100);
  const toolCode = trimmed.match(/^tl[- ]?(\d+)$/i);
  if (toolCode) return `TL-${toolCode[1].padStart(3, "0")}`;
  const rowCode = trimmed.match(/^tool-(\d+)$/i);
  if (rowCode) return `TOOL-${rowCode[1]}`;
  return trimmed.toLowerCase();
}

export function toIntent(name: string, args: Record<string, unknown>): Intent | null {
  switch (name) {
    case "tool_status": {
      const query = clean(args.query);
      return query ? { tool: name, query, bare: false } : null;
    }
    case "inventory_summary":
      return { tool: name, focus: pick(args.focus, ["all", "available"], "all") };
    case "tools_by_status": {
      const group = pick(args.group, ["out", "missing", "maintenance", "damaged", ""], "");
      return group ? { tool: name, group } : null;
    }
    case "dispatch_status": {
      const match = clean(args.code).match(/^out[- ]?(\d{4})[- ]?(\d+)$/);
      const code = match ? `OUT-${match[1]}-${match[2].padStart(3, "0")}` : null;
      return { tool: name, code, filter: pick(args.filter, ["all", "active", "overdue"], "all") };
    }
    case "site_status": {
      const query = clean(args.query);
      const filter = pick(args.filter, ["all", "complete", "incomplete"], "all");
      // A question about one site must not hide it because of its status.
      return { tool: name, query, filter: query ? "all" : filter };
    }
    case "recent_activity":
      return { tool: name, query: clean(args.query) };
    case "help":
      return { tool: name, reason: pick(args.reason, ["greeting", "unknown"], "unknown") };
    default:
      return null;
  }
}

export interface IlmuOptions {
  apiKey: string | undefined;
  model?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

/** Returns null whenever ILMU cannot be used, so the caller can fall back to the rules. */
export async function understand(message: string, options: IlmuOptions): Promise<Intent | null> {
  const apiKey = options.apiKey?.trim();
  if (!apiKey) return null;

  try {
    const response = await (options.fetch ?? fetch)(ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: options.model?.trim() || DEFAULT_MODEL,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: message },
        ],
        tools: TOOLS,
        tool_choice: "required",
        reasoning_effort: "low",
        temperature: 0,
        max_tokens: 200,
      }),
      signal: AbortSignal.timeout(options.timeoutMs ?? 8000),
    });

    const body = await response.json().catch(() => null);
    if (!response.ok) {
      const code = response.headers.get("x-ilmu-error-code") ?? body?.error?.code ?? "unknown";
      console.warn(`ILMU request failed: HTTP ${response.status}, code ${code}`);
      return null;
    }

    const call = body?.choices?.[0]?.message?.tool_calls?.[0]?.function;
    if (!call) {
      console.warn("ILMU reply had no tool call");
      return null;
    }
    const args: unknown = JSON.parse(call.arguments || "{}");
    if (!args || typeof args !== "object") return null;
    return toIntent(String(call.name), args as Record<string, unknown>);
  } catch (err) {
    console.warn(`ILMU request error: ${err instanceof Error ? err.name : "unknown"}`);
    return null;
  }
}

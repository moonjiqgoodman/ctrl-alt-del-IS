// Rule-based intent matcher: no AI and no imports, so it can be unit tested on its own.

export type ToolGroup = "out" | "missing" | "maintenance" | "damaged";
export type DispatchFilter = "all" | "active" | "overdue";
export type SiteFilter = "all" | "complete" | "incomplete";

export type Intent =
  | { tool: "tool_status"; query: string; bare: boolean }
  | { tool: "inventory_summary"; focus: "all" | "available" }
  | { tool: "tools_by_status"; group: ToolGroup }
  | { tool: "dispatch_status"; code: string | null; filter: DispatchFilter }
  | { tool: "site_status"; query: string; filter: SiteFilter }
  | { tool: "recent_activity"; query: string }
  | { tool: "help"; reason: "greeting" | "unknown" };

const FILLER = new Set(
  (
    "a an the is are was were be of for in on at to from with me my our us we i you it its there this that these those " +
    "show list give get check tell find see view what whats which where wheres who whos how when has have had do does did can could " +
    "please pls status state current currently now right today all any many much left tool tools item items equipment " +
    "and or about info details detail located location holding took taken"
  ).split(" "),
);

function subject(text: string, extra: string[] = []): string {
  const skip = new Set(extra);
  return text
    .split(" ")
    .filter((word) => word && !FILLER.has(word) && !skip.has(word))
    .join(" ");
}

export function parseIntent(input: string): Intent {
  const text = input
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[?!.,;:"()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!text) return { tool: "help", reason: "unknown" };
  if (/^(hi|hello|hey|help|good (morning|afternoon|evening)|what can you do|examples?)( there| me| bot)?$/.test(text)) {
    return { tool: "help", reason: "greeting" };
  }

  const dispatchCode = text.match(/\bout[- ]?(\d{4})[- ]?(\d+)\b/);
  if (dispatchCode) {
    const code = `OUT-${dispatchCode[1]}-${dispatchCode[2].padStart(3, "0")}`;
    return { tool: "dispatch_status", code, filter: "all" };
  }

  const toolCode = text.match(/\btl[- ]?(\d+)\b/);
  // The Tools page labels rows "TOOL-<id>", so people type that form too.
  const rowCode = text.match(/\btool-(\d+)\b/);
  let code = toolCode ? `TL-${toolCode[1].padStart(3, "0")}` : null;
  if (!code && rowCode) code = `TOOL-${rowCode[1]}`;

  if (/\b(activity|activities|history|logs?|audit trail|recent|latest)\b/.test(text)) {
    const rest = subject(text, ["activity", "activities", "history", "log", "logs", "audit", "trail", "recent", "latest"]);
    return { tool: "recent_activity", query: code ?? rest };
  }
  if (code) return { tool: "tool_status", query: code, bare: false };

  if (/\b(dispatch|dispatches|trips?|overdue|late)\b/.test(text)) {
    let filter: DispatchFilter = "all";
    if (/\b(overdue|late)\b/.test(text)) filter = "overdue";
    else if (/\b(active|current|currently|ongoing|open|now)\b/.test(text)) filter = "active";
    return { tool: "dispatch_status", code: null, filter };
  }

  const readiness = text.match(/^is (.+?) (complete|completed|ready|incomplete)$/);
  if (readiness || /\bsites?\b/.test(text)) {
    let filter: SiteFilter = "all";
    if (/\b(incomplete|not complete|not ready|problems?|issues?)\b/.test(text)) filter = "incomplete";
    else if (/\b(complete|completed|ready)\b/.test(text)) filter = "complete";
    const siteWords = ["site", "sites", "complete", "completed", "incomplete", "ready", "not", "problem", "problems"];
    const query = subject(readiness ? readiness[1] : text, [...siteWords, "issue", "issues"]);
    // "is penang complete" asks about one site, so do not filter it out by its own wording.
    return { tool: "site_status", query, filter: query ? "all" : filter };
  }

  if (/\b(missing|lost)\b/.test(text)) return { tool: "tools_by_status", group: "missing" };
  if (/\b(maintenance|repair|servicing)\b/.test(text)) return { tool: "tools_by_status", group: "maintenance" };
  if (/\b(damaged|broken|faulty)\b/.test(text)) return { tool: "tools_by_status", group: "damaged" };

  const outWords = ["out", "checked", "outstation", "dispatched", "borrowed"];
  if (/\b(checked out|on outstation|dispatched|borrowed|out)\b/.test(text) && !subject(text, outWords)) {
    return { tool: "tools_by_status", group: "out" };
  }

  const stockWords = ["inventory", "stock", "summary", "overview", "count", "total"];
  if (/\b(available|in stock)\b/.test(text)) {
    const rest = subject(text, [...stockWords, "available"]);
    return rest ? { tool: "tool_status", query: rest, bare: false } : { tool: "inventory_summary", focus: "available" };
  }
  if (/\b(inventory|stock|summary|overview|how many tools)\b/.test(text) && !subject(text, stockWords)) {
    return { tool: "inventory_summary", focus: "all" };
  }

  const query = subject(text, [...outWords, ...stockWords]);
  if (!query) return { tool: "help", reason: "unknown" };
  const asked = /\b(where|wheres|who|whos|status|check|find|how many)\b/.test(text);
  return { tool: "tool_status", query, bare: !asked };
}

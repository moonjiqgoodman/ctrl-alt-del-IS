// Recognises requests to change a tool. Pure and import-free, so it can be unit tested.

export type ChangeField = "status" | "location" | "quantity" | "name" | "condition" | "notes" | "brand";

export type ToolChange =
  | { op: "create"; name: string; quantity: number; category: string; location: string }
  | { op: "update"; tool: string; field: ChangeField; value: string }
  | { op: "retire"; tool: string }
  | { op: "restore"; tool: string };

export type ParsedChange = { change: ToolChange } | { refused: string } | null;

const FIELDS: Record<string, ChangeField> = {
  status: "status",
  location: "location",
  storage: "location",
  "storage location": "location",
  quantity: "quantity",
  qty: "quantity",
  "total quantity": "quantity",
  name: "name",
  condition: "condition",
  note: "notes",
  notes: "notes",
  brand: "brand",
  model: "brand",
};
const FIELD_PATTERN = Object.keys(FIELDS)
  .sort((a, b) => b.length - a.length)
  .join("|");

const VERBS = /^(add|create|register|mark|set|change|update|edit|rename|move|retire|delete|remove|erase|restore|reactivate)\b/i;

export function toolRef(value: string): string {
  const ref = value.trim().replace(/^(the )?(tool )?/i, "");
  const code = ref.match(/^tl[- ]?(\d+)$/i);
  if (code) return `TL-${code[1].padStart(3, "0")}`;
  const row = ref.match(/^tool-(\d+)$/i);
  return row ? `TOOL-${row[1]}` : ref;
}

function parseCreate(rest: string): ParsedChange {
  const parts = rest.split(",").map((part) => part.trim());
  const change = { op: "create" as const, name: parts[0] ?? "", quantity: 1, category: "", location: "" };
  for (const part of parts.slice(1)) {
    const pair = part.match(/^(quantity|qty|category|location)\s*[:=]?\s+(.+)$/i);
    if (!pair) return { refused: `I didn't understand “${part}”. Use quantity, category and location.` };
    const key = pair[1].toLowerCase();
    if (key === "category") change.category = pair[2];
    else if (key === "location") change.location = pair[2];
    else change.quantity = Number(pair[2]);
  }
  return { change };
}

export function parseChange(input: string): ParsedChange {
  const text = input
    .trim()
    .replace(/^(please|pls|can you|could you|i want to|i need to)\s+/i, "")
    .replace(/[.!?]+$/, "")
    .trim();
  const verb = text.match(VERBS)?.[1].toLowerCase();
  if (!verb) return null;

  const create = text.match(/^(?:add|create|register)\s+(?:a\s+)?(?:new\s+)?tool\s+(?:called\s+|named\s+)?(.+)$/i);

  // Limits come first, so a refused request never reaches the matcher below.
  if (!create && /\b(users?|passwords?|accounts?|sites?|dispatch(es)?|teams?|database|table)\b/i.test(text)) {
    return { refused: "From chat I can only change tools. Use the normal pages for users, sites and dispatches." };
  }
  if (!create && /\b(all|every|each|everything)\b/i.test(text)) {
    return { refused: "I only change one tool at a time. Give me a single tool code." };
  }
  if ((text.match(/\btl[- ]?\d+\b|\btool-\d+\b/gi)?.length ?? 0) > 1) {
    return { refused: "I only change one tool at a time. Give me a single tool code." };
  }

  if (create) return parseCreate(create[1]);

  const mark = text.match(/^mark\s+(.+?)\s+as\s+(.+)$/i);
  if (mark) {
    const value = mark[2].toLowerCase().replace(/^(in|under)\s+/, "");
    if (value === "retired") return { change: { op: "retire", tool: toolRef(mark[1]) } };
    const field = ["good", "fair", "damaged"].includes(value) ? "condition" : "status";
    return { change: { op: "update", tool: toolRef(mark[1]), field, value } };
  }

  const set = text.match(
    new RegExp(`^(?:set|change|update|edit)\\s+(?:the\\s+)?(${FIELD_PATTERN})\\s+(?:of|for)\\s+(.+?)\\s+to\\s+(.+)$`, "i"),
  );
  if (set) {
    return { change: { op: "update", tool: toolRef(set[2]), field: FIELDS[set[1].toLowerCase()], value: set[3] } };
  }

  const renameOrMove = text.match(/^(rename|move)\s+(.+?)\s+to\s+(.+)$/i);
  if (renameOrMove) {
    const field = renameOrMove[1].toLowerCase() === "rename" ? "name" : "location";
    return { change: { op: "update", tool: toolRef(renameOrMove[2]), field, value: renameOrMove[3] } };
  }

  const single = text.match(/^(retire|delete|remove|erase|restore|reactivate)\s+(.+)$/i);
  if (single) {
    const op = /^(restore|reactivate)$/i.test(single[1]) ? "restore" : "retire";
    return { change: { op, tool: toolRef(single[2]) } };
  }

  return { refused: "I didn't understand that change. Try “mark TL-002 as maintenance” or tap “Examples”." };
}

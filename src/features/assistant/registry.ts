// MCP-style tool registry: each capability has a name, a description and a handler.
// An AI model or an MCP server could call these same tools later.
import type { RowDataPacket } from "@/lib/db";

import { bulletList, formatDate, label, person } from "./format";
import type { Intent } from "./intent";
import * as q from "./queries";

export interface AssistantReply {
  text: string;
  suggestions: string[];
}

type Handlers = {
  [Name in Intent["tool"]]: {
    description: string;
    run: (input: Extract<Intent, { tool: Name }>) => Promise<AssistantReply>;
  };
};

const reply = (text: string, ...suggestions: string[]): AssistantReply => ({ text, suggestions });

const statusOf = (t: RowDataPacket) =>
  String(t.tool_condition).toLowerCase() === "retired" ? "Retired" : label(t.status);

const toolLine = (t: RowDataPacket) =>
  `${t.asset_code} ${t.name}: ${statusOf(t)} (${t.available_qty} of ${t.total_qty} available)`;

const NOT_UNDERSTOOD = "I didn't understand that. Try one of these examples, or tap “Examples” above.";

async function describeTool(tool: RowDataPacket): Promise<AssistantReply> {
  const out = await q.openAssignments(Number(tool.id));
  const lines = [
    `${tool.asset_code} · ${tool.name}`,
    `Status: ${statusOf(tool)}`,
    `Available: ${tool.available_qty} of ${tool.total_qty}`,
    `Condition: ${label(tool.tool_condition)}`,
  ];
  if (tool.storage_location) lines.push(`Storage: ${tool.storage_location}`);
  if (out.length > 0) {
    lines.push("", "Currently out:");
    lines.push(
      bulletList(
        out.map(
          (a) =>
            `${a.qty_outstanding} × ${a.dispatch_code} to ${a.destination}, ` +
            `PIC ${person(a.pic_name, a.pic_user_id)}, due ${formatDate(a.expected_return_date)}`,
        ),
      ),
    );
  }
  const next = out[0] ? [`Status of ${out[0].dispatch_code}`] : [];
  return reply(lines.join("\n"), ...next, `History of ${tool.asset_code}`, "What tools are available?");
}

async function describeSites(sites: RowDataPacket[]): Promise<AssistantReply> {
  const blocks = await Promise.all(
    sites.slice(0, 10).map(async (site) => {
      const lines = [`${site.site_name}: ${label(site.status)}`];
      lines.push(`PIC: ${person(site.pic_name, site.default_pic_user_id)}`);
      if (String(site.status).toLowerCase() === "incomplete") {
        const problems = await q.siteProblems(Number(site.id));
        if (problems.length > 0) {
          lines.push(bulletList(problems.map((p) => `${p.problem_title}${p.reason ? `: ${p.reason}` : ""}`)));
        } else if (site.incomplete_reason) {
          lines.push(`Reason: ${site.incomplete_reason}`);
        }
      }
      return lines.join("\n");
    }),
  );
  return reply(blocks.join("\n\n"), "Which sites are incomplete?", "Show recent activity");
}

export const assistantTools: Handlers = {
  tool_status: {
    description: "Status and location of one tool, by asset code or name",
    async run({ query, bare }) {
      const tools = await q.findTools(query);
      if (tools.length === 1) return describeTool(tools[0]);
      if (tools.length > 1) {
        return reply(
          `I found several matches. Which one do you mean?\n${bulletList(tools.map(toolLine))}`,
          ...tools.slice(0, 3).map((t) => `Where is ${t.asset_code}?`),
        );
      }
      const sites = await q.findSites(query, "all");
      if (sites.length > 0) return describeSites(sites);
      const text = bare ? NOT_UNDERSTOOD : `I couldn't find a tool or site matching “${query}”.`;
      return reply(text, "What tools are available?", "Which sites are incomplete?", "Show recent activity");
    },
  },
  inventory_summary: {
    description: "Totals for the inventory, or the list of available tools",
    async run({ focus }) {
      const tools = await q.allTools();
      const available = tools.filter((t) => Number(t.available_qty) > 0);
      const units = (key: string) => tools.reduce((sum, t) => sum + Number(t[key] ?? 0), 0);
      const heading = `${units("available_qty")} of ${units("total_qty")} units are available across ${tools.length} tools.`;
      const list = focus === "available" ? available : tools;
      return reply(
        list.length ? `${heading}\n${bulletList(list.map(toolLine))}` : heading,
        "Which tools are out?",
        "Which tools are missing?",
      );
    },
  },
  tools_by_status: {
    description: "Tools that are out, missing, in maintenance or damaged",
    async run({ group }) {
      const names = { out: "out", missing: "missing", maintenance: "in maintenance", damaged: "damaged" };
      const tools = await q.toolsInGroup(group);
      const text = tools.length
        ? `${tools.length} tool(s) ${names[group]}:\n${bulletList(tools.map(toolLine))}`
        : `No tools are ${names[group]} right now.`;
      const next = tools[0] ? [`Where is ${tools[0].asset_code}?`] : [];
      return reply(text, ...next, "What tools are available?", "Show overdue dispatches");
    },
  },
  dispatch_status: {
    description: "One outstation dispatch by code, or active and overdue dispatches",
    async run({ code, filter }) {
      if (code) {
        const [d] = await q.findDispatch(code);
        if (!d) return reply(`I couldn't find a dispatch with code ${code}.`, "Show active dispatches");
        const items = await q.dispatchItems(Number(d.id));
        const lines = [
          `${d.dispatch_code} · ${d.project_name}`,
          `Status: ${label(d.status)}${d.is_overdue ? " (past its return date)" : ""}`,
          `Destination: ${d.destination}`,
          `PIC: ${person(d.pic_name, d.pic_user_id)}`,
          `Departed: ${formatDate(d.depart_date)}`,
          d.actual_return_date
            ? `Returned: ${formatDate(d.actual_return_date)}`
            : `Due back: ${formatDate(d.expected_return_date)}`,
        ];
        if (items.length > 0) {
          lines.push("", "Items:");
          lines.push(
            bulletList(
              items.map(
                (i) =>
                  `${i.asset_code} ${i.name}: ${i.qty_out} out, ${i.qty_returned} returned, ${i.qty_missing} missing`,
              ),
            ),
          );
        }
        const next = items[0] ? [`Where is ${items[0].asset_code}?`] : [];
        return reply(lines.join("\n"), ...next, "Show overdue dispatches");
      }
      const rows = await q.listDispatches(filter);
      const kind = filter === "all" ? "" : `${filter} `;
      if (rows.length === 0) return reply(`There are no ${kind}dispatches.`, "Show active dispatches");
      const lines = rows.map(
        (d) =>
          `${d.dispatch_code} to ${d.destination}: ${d.is_overdue ? "Overdue" : label(d.status)}, ` +
          `due ${formatDate(d.expected_return_date)}`,
      );
      const heading = { all: "Dispatches", active: "Active dispatches", overdue: "Overdue dispatches" }[filter];
      return reply(
        `${heading}:\n${bulletList(lines)}`,
        `Status of ${rows[0].dispatch_code}`,
        "Which tools are out?",
      );
    },
  },
  site_status: {
    description: "Readiness of one site, or all complete or incomplete sites",
    async run({ query, filter }) {
      const sites = await q.findSites(query, filter);
      if (sites.length > 0) return describeSites(sites);
      const kind = filter === "all" ? "" : `${filter} `;
      const text = query ? `I couldn't find a site matching “${query}”.` : `There are no ${kind}sites.`;
      return reply(text, "Show all sites", "Show active dispatches");
    },
  },
  recent_activity: {
    description: "Latest audit log entries, optionally for one tool",
    async run({ query }) {
      let toolId: number | null = null;
      if (query) {
        const tools = await q.findTools(query);
        if (tools.length === 0) return reply(`I couldn't find a tool matching “${query}”.`, "Show recent activity");
        if (tools.length > 1) {
          return reply(
            `Which tool do you mean?\n${bulletList(tools.map(toolLine))}`,
            ...tools.slice(0, 3).map((t) => `History of ${t.asset_code}`),
          );
        }
        toolId = Number(tools[0].id);
      }
      const rows = await q.recentActivity(toolId);
      if (rows.length === 0) return reply("No activity has been recorded yet.", "What tools are available?");
      const lines = rows.map(
        (a) =>
          `${formatDate(a.created_at)}: ${label(a.action)} ${a.qty_affected} × ${a.asset_code ?? "deleted tool"} ` +
          `by ${person(a.user_name, a.performed_by)}${a.dispatch_code ? ` (${a.dispatch_code})` : ""}`,
      );
      return reply(`Recent activity:\n${bulletList(lines)}`, "Which tools are out?", "Show active dispatches");
    },
  },
  help: {
    description: "Greeting and example questions",
    async run({ reason }) {
      const text =
        reason === "greeting"
          ? "Hello! Ask me about tools, dispatches or sites. Here are some examples."
          : NOT_UNDERSTOOD;
      return reply(text, "What tools are available?", "Show active dispatches", "Which sites are incomplete?");
    },
  },
};

export function runIntent(intent: Intent): Promise<AssistantReply> {
  const handler = assistantTools[intent.tool].run as (input: Intent) => Promise<AssistantReply>;
  return handler(intent);
}

// Read-only database lookups. Every statement here is a parameterised SELECT.
import type { RowDataPacket } from "@/lib/db";

import { db } from "@/lib/db";

import type { DispatchFilter, SiteFilter, ToolGroup } from "./intent";

async function select(sql: string, params: unknown[] = []): Promise<RowDataPacket[]> {
  const [rows] = await db.query<RowDataPacket[]>(sql, params);
  return rows;
}

// Turns a typed word into a LIKE pattern, treating % and _ as ordinary characters.
function like(word: string): string {
  return `%${word.replace(/[\\%_]/g, "\\$&")}%`;
}

function words(query: string): string[] {
  return query
    .split(" ")
    .filter(Boolean)
    .slice(0, 6)
    .map((word) => (word.length > 3 && word.endsWith("s") ? word.slice(0, -1) : word));
}

const TOOL_COLUMNS = `
  t.id, t.asset_code, t.name, t.brand_model, t.total_qty, t.available_qty,
  t.status, t."condition" AS tool_condition, t.storage_location`;

export async function findTools(query: string) {
  const rowCode = query.match(/^TOOL-(\d+)$/);
  if (rowCode) return select(`SELECT ${TOOL_COLUMNS} FROM tools t WHERE t.id = ?`, [Number(rowCode[1])]);

  const terms = words(query);
  if (terms.length === 0) return [];
  const where = terms
    .map(() => "CONCAT_WS(' ', t.asset_code, t.name, t.brand_model, c.name) ILIKE ?")
    .join(" AND ");
  return select(
    `SELECT ${TOOL_COLUMNS} FROM tools t LEFT JOIN tool_categories c ON c.id = t.category_id
     WHERE ${where} ORDER BY t.asset_code LIMIT 11`,
    terms.map(like),
  );
}

export function openAssignments(toolId: number) {
  return select(
    `SELECT d.dispatch_code, d.destination, d.expected_return_date, d.pic_user_id, u.name AS pic_name,
            di.qty_out - di.qty_returned - di.qty_missing AS qty_outstanding
     FROM dispatch_items di
     JOIN outstation_dispatches d ON d.id = di.dispatch_id
     LEFT JOIN users u ON u.id = d.pic_user_id
     WHERE di.tool_id = ? AND LOWER(d.status) NOT IN ('completed', 'draft')
       AND di.qty_out - di.qty_returned - di.qty_missing > 0
     ORDER BY d.expected_return_date`,
    [toolId],
  );
}

export function allTools() {
  return select(`SELECT ${TOOL_COLUMNS} FROM tools t ORDER BY t.asset_code`);
}

export function toolsInGroup(group: ToolGroup) {
  const where: Record<ToolGroup, string> = {
    out: "LOWER(t.status) IN ('on_outstation', 'partial_out', 'in use')",
    missing: "LOWER(t.status) = 'missing'",
    maintenance: "LOWER(t.status) = 'maintenance'",
    damaged: `LOWER(t."condition") = 'damaged'`,
  };
  return select(`SELECT ${TOOL_COLUMNS} FROM tools t WHERE ${where[group]} ORDER BY t.asset_code`);
}

const OVERDUE = `(LOWER(d.status) = 'overdue' OR (LOWER(d.status) IN ('checked_out', 'partially_returned')
  AND d.expected_return_date < (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date))`;

const DISPATCH_SELECT = `
  SELECT d.id, d.dispatch_code, d.project_name, d.destination, d.status, d.depart_date,
         d.expected_return_date, d.actual_return_date, d.pic_user_id, u.name AS pic_name,
         ${OVERDUE} AS is_overdue
  FROM outstation_dispatches d LEFT JOIN users u ON u.id = d.pic_user_id`;

export function listDispatches(filter: DispatchFilter) {
  const where = {
    all: "",
    active: "WHERE LOWER(d.status) IN ('checked_out', 'partially_returned', 'overdue')",
    overdue: `WHERE ${OVERDUE}`,
  }[filter];
  return select(`${DISPATCH_SELECT} ${where} ORDER BY d.depart_date DESC, d.id DESC LIMIT 11`);
}

export function findDispatch(code: string) {
  return select(`${DISPATCH_SELECT} WHERE d.dispatch_code = ? LIMIT 1`, [code]);
}

export function dispatchItems(dispatchId: number) {
  return select(
    `SELECT t.asset_code, t.name, di.qty_out, di.qty_returned, di.qty_missing
     FROM dispatch_items di LEFT JOIN tools t ON t.id = di.tool_id
     WHERE di.dispatch_id = ? ORDER BY t.asset_code`,
    [dispatchId],
  );
}

export function findSites(query: string, filter: SiteFilter) {
  const clauses: string[] = [];
  const params: string[] = [];
  for (const term of words(query)) {
    clauses.push("CONCAT_WS(' ', s.site_name, s.address) ILIKE ?");
    params.push(like(term));
  }
  if (filter !== "all") {
    clauses.push("LOWER(s.status) = ?");
    params.push(filter);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  return select(
    `SELECT s.id, s.site_name, s.status, s.incomplete_reason, s.default_pic_user_id, u.name AS pic_name
     FROM sites s LEFT JOIN users u ON u.id = s.default_pic_user_id
     ${where} ORDER BY s.site_name LIMIT 11`,
    params,
  );
}

export function siteProblems(siteId: number) {
  return select("SELECT problem_title, reason FROM site_problems WHERE site_id = ? ORDER BY id", [siteId]);
}

export function recentActivity(toolId: number | null) {
  const where = toolId ? "WHERE a.tool_id = ?" : "";
  return select(
    `SELECT a.action, a.qty_affected, a.created_at, a.performed_by, u.name AS user_name,
            t.asset_code, t.name AS tool_name, d.dispatch_code
     FROM audit_logs a
     LEFT JOIN tools t ON t.id = a.tool_id
     LEFT JOIN users u ON u.id = a.performed_by
     LEFT JOIN outstation_dispatches d ON d.id = a.dispatch_id
     ${where} ORDER BY a.created_at DESC, a.id DESC LIMIT 6`,
    toolId ? [toolId] : [],
  );
}

export async function exampleValues() {
  const [tool] = await select(
    "SELECT asset_code FROM tools ORDER BY (LOWER(status) = 'available'), asset_code LIMIT 1",
  );
  const [history] = await select(
    `SELECT t.asset_code FROM audit_logs a JOIN tools t ON t.id = a.tool_id
     ORDER BY a.created_at DESC, a.id DESC LIMIT 1`,
  );
  const [dispatch] = await select("SELECT dispatch_code FROM outstation_dispatches ORDER BY id DESC LIMIT 1");
  const [site] = await select("SELECT site_name FROM sites ORDER BY id DESC LIMIT 1");
  return {
    toolCode: tool?.asset_code as string | undefined,
    historyCode: history?.asset_code as string | undefined,
    dispatchCode: dispatch?.dispatch_code as string | undefined,
    siteName: site ? String(site.site_name).split(",")[0].trim() : undefined,
  };
}

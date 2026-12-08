// Builds the preview of a change and applies it. Server only.
import { revalidatePath } from "next/cache";

import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "@/lib/db";

import { db } from "@/lib/db";

import type { ToolChange } from "./change-intent";
import { checkChange, checkCreate, type ToolSnapshot } from "./change-rules";
import { findTools } from "./queries";

export type PlannedChange =
  | { change: Extract<ToolChange, { op: "create" }>; categoryId: number }
  | { change: Exclude<ToolChange, { op: "create" }>; toolId: number; seen: string };

export type Preview = { ok: true; title: string; lines: string[]; plan: PlannedChange } | { ok: false; error: string };

export type Applied = { ok: true; message: string; code: string } | { ok: false; error: string };

async function select(on: Pool | PoolConnection, sql: string, params: unknown[]): Promise<RowDataPacket[]> {
  const [rows] = await on.query<RowDataPacket[]>(sql, params);
  return rows;
}

async function snapshot(on: Pool | PoolConnection, toolId: number, lock = false): Promise<ToolSnapshot | null> {
  const [t] = await select(
    on,
    `SELECT id, asset_code, name, brand_model, notes, storage_location, total_qty, available_qty, status,
            "condition" AS tool_condition
     FROM tools WHERE id = ?${lock ? " FOR UPDATE" : ""}`,
    [toolId],
  );
  if (!t) return null;
  const [out] = await select(
    on,
    `SELECT COALESCE(SUM(di.qty_out - di.qty_returned - di.qty_missing), 0) AS out_qty
     FROM dispatch_items di JOIN outstation_dispatches d ON d.id = di.dispatch_id
     WHERE di.tool_id = ? AND LOWER(d.status) NOT IN ('completed', 'draft')`,
    [toolId],
  );
  return {
    id: Number(t.id),
    assetCode: String(t.asset_code),
    name: String(t.name),
    brand: String(t.brand_model ?? ""),
    notes: String(t.notes ?? ""),
    location: String(t.storage_location ?? ""),
    totalQty: Number(t.total_qty),
    availableQty: Number(t.available_qty),
    status: String(t.status ?? ""),
    condition: String(t.tool_condition ?? ""),
    outQty: Math.max(0, Number(out?.out_qty ?? 0)),
  };
}

async function nameTaken(on: Pool | PoolConnection, name: string, exceptId = 0): Promise<boolean> {
  const rows = await select(on, "SELECT id FROM tools WHERE LOWER(name) = LOWER(?) AND id <> ? LIMIT 1", [name, exceptId]);
  return rows.length > 0;
}

export async function previewChange(change: ToolChange): Promise<Preview> {
  if (change.op === "create") {
    const problem = checkCreate(change);
    if (problem) return { ok: false, error: problem };
    const categories = await select(db, "SELECT id, name FROM tool_categories ORDER BY name", []);
    const wanted = change.category.trim().toLowerCase();
    const category = categories.find((c) => String(c.name).toLowerCase() === wanted);
    if (!category) {
      const names = categories.map((c) => c.name).join(", ");
      return { ok: false, error: `There is no category “${change.category}”. Choose one of: ${names}.` };
    }
    const name = change.name.trim();
    if (await nameTaken(db, name)) return { ok: false, error: `A tool named “${name}” already exists.` };
    const location = change.location.trim() || "Main Store";
    return {
      ok: true,
      title: "Add a new tool",
      lines: [`Name: ${name}`, `Quantity: ${change.quantity}`, `Category: ${category.name}`, `Location: ${location}`],
      plan: { change: { ...change, name, location }, categoryId: Number(category.id) },
    };
  }

  const matches = await findTools(change.tool);
  if (matches.length === 0) return { ok: false, error: `I couldn't find a tool matching “${change.tool}”.` };
  if (matches.length > 1) {
    const codes = matches.slice(0, 5).map((t) => `${t.asset_code} ${t.name}`);
    return { ok: false, error: `Several tools match. Use the code:\n${codes.join("\n")}` };
  }
  const tool = await snapshot(db, Number(matches[0].id));
  if (!tool) return { ok: false, error: "That tool no longer exists." };
  const verdict = checkChange(change, tool);
  if (!verdict.ok) return verdict;
  if (change.op === "update" && change.field === "name" && (await nameTaken(db, change.value.trim(), tool.id))) {
    return { ok: false, error: `A tool named “${change.value.trim()}” already exists.` };
  }
  const verb = { update: "Change", retire: "Retire", restore: "Restore" }[change.op];
  return {
    ok: true,
    title: `${verb} ${tool.assetCode} ${tool.name}`,
    lines: verdict.lines,
    plan: { change, toolId: tool.id, seen: JSON.stringify(tool) },
  };
}

async function audit(
  conn: PoolConnection,
  entry: [toolId: number, userId: number, action: string, qty: number, before: string | null, after: string, note: string],
) {
  await conn.query(
    `INSERT INTO audit_logs (tool_id, performed_by, action, qty_affected, previous_status, new_status, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    entry,
  );
}

async function create(conn: PoolConnection, plan: Extract<PlannedChange, { categoryId: number }>, userId: number) {
  const { name, quantity, location } = plan.change;
  // Held until the transaction ends, so two people cannot be given the same code.
  await conn.query("SELECT pg_advisory_xact_lock(hashtext('asset_code'))");
  const [last] = await select(
    conn,
    "SELECT MAX(CAST(SUBSTRING(asset_code FROM 4) AS INTEGER)) AS n FROM tools WHERE SUBSTRING(asset_code FROM 1) ~* '^TL-[0-9]+$'",
    [],
  );
  if (await nameTaken(conn, name)) return { ok: false as const, error: `A tool named “${name}” already exists.` };
  const code = `TL-${String(Number(last?.n ?? 0) + 1).padStart(3, "0")}`;
  const [result] = await conn.query<ResultSetHeader>(
    `INSERT INTO tools (category_id, asset_code, name, is_serialized, total_qty, available_qty, status, storage_location)
     VALUES (?, ?, ?, ?, ?, ?, 'available', ?)`,
    [plan.categoryId, code, name, quantity === 1 ? 1 : 0, quantity, quantity, location],
  );
  await audit(conn, [result.insertId, userId, "spot_audit", quantity, null, "available", `Chat: added ${code} ${name}`]);
  return { ok: true as const, code, message: `Added ${code} ${name} (${quantity} unit(s)).` };
}

async function modify(conn: PoolConnection, plan: Extract<PlannedChange, { toolId: number }>, userId: number) {
  const tool = await snapshot(conn, plan.toolId, true);
  if (!tool || JSON.stringify(tool) !== plan.seen) {
    return { ok: false as const, error: "This tool changed after the preview, so nothing was saved. Please ask again." };
  }
  const verdict = checkChange(plan.change, tool);
  if (!verdict.ok) return verdict;

  // Column names come from the fixed list in change-rules, never from the user.
  const columns = Object.keys(verdict.updates) as (keyof typeof verdict.updates)[];
  await conn.query(`UPDATE tools SET ${columns.map((c) => `"${c}" = ?`).join(", ")} WHERE id = ?`, [
    ...columns.map((c) => verdict.updates[c]),
    tool.id,
  ]);
  const note = `Chat: ${verdict.lines.filter((line) => line.includes("→")).join("; ")}`;
  const before = tool.condition === "retired" ? "retired" : tool.status;
  const after = plan.change.op === "retire" ? "retired" : verdict.newStatus;
  await audit(conn, [tool.id, userId, verdict.auditAction, tool.totalQty, before, after, note]);
  return {
    ok: true as const,
    code: tool.assetCode,
    message: `Saved. ${tool.assetCode} ${tool.name}\n${verdict.lines.join("\n")}`,
  };
}

export async function applyChange(plan: PlannedChange, userId: number): Promise<Applied> {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const result = "categoryId" in plan ? await create(conn, plan, userId) : await modify(conn, plan, userId);
    if (result.ok) await conn.commit();
    else await conn.rollback();
    if (result.ok) for (const path of ["/", "/tools", "/dashboard", "/outstation"]) revalidatePath(path);
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

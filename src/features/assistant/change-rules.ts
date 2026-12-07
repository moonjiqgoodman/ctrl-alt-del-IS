// The limits on changing a tool. Pure and import-free (types only), so it can be unit tested.
import type { ToolChange } from "./change-intent";

export const MAX_QUANTITY = 10_000;

export interface ToolSnapshot {
  id: number;
  assetCode: string;
  name: string;
  brand: string;
  notes: string;
  location: string;
  totalQty: number;
  availableQty: number;
  status: string;
  condition: string;
  /** Units still out on open dispatches. */
  outQty: number;
}

export type Column = "name" | "brand_model" | "notes" | "storage_location" | "total_qty" | "available_qty" | "status" | "condition";

export type Verdict =
  | {
      ok: true;
      updates: Partial<Record<Column, string | number>>;
      lines: string[];
      auditAction: "maintenance" | "reported_missing" | "spot_audit";
      newStatus: string;
    }
  | { ok: false; error: string };

const refuse = (error: string): Verdict => ({ ok: false, error });

function stockStatus(total: number, available: number): string {
  if (available >= total) return "available";
  return available === 0 ? "on_outstation" : "partial_out";
}

function words(value: string): string {
  return value ? value.replaceAll("_", " ") : "not set";
}

const TEXT_FIELDS = {
  name: { column: "name", label: "Name", max: 150 },
  location: { column: "storage_location", label: "Location", max: 100 },
  brand: { column: "brand_model", label: "Brand / model", max: 150 },
  notes: { column: "notes", label: "Notes", max: 500 },
} as const;

export function checkChange(change: Exclude<ToolChange, { op: "create" }>, tool: ToolSnapshot): Verdict {
  const retired = tool.condition.toLowerCase() === "retired";
  const status = tool.status.toLowerCase();
  const done = (
    updates: Partial<Record<Column, string | number>>,
    lines: string[],
    auditAction: "maintenance" | "reported_missing" | "spot_audit" = "spot_audit",
  ): Verdict => ({ ok: true, updates, lines, auditAction, newStatus: String(updates.status ?? tool.status) });

  if (change.op === "retire") {
    if (retired) return refuse(`${tool.assetCode} is already retired.`);
    if (tool.outQty > 0) return refuse(`${tool.assetCode} still has ${tool.outQty} unit(s) out. Return them first.`);
    return done({ condition: "retired", available_qty: 0 }, [
      `Condition: ${words(tool.condition)} → retired`,
      `Available: ${tool.availableQty} → 0`,
      "The record and its history are kept. You can restore it later.",
    ]);
  }

  if (change.op === "restore") {
    if (!retired) return refuse(`${tool.assetCode} is not retired.`);
    const available = Math.max(0, tool.totalQty - tool.outQty);
    return done({ condition: "good", available_qty: available, status: stockStatus(tool.totalQty, available) }, [
      "Condition: retired → good",
      `Available: ${tool.availableQty} → ${available}`,
    ]);
  }

  if (retired) return refuse(`${tool.assetCode} is retired. Restore it before changing it.`);
  const value = change.value.trim();

  if (change.field === "status") {
    const next = value.toLowerCase();
    if (!["available", "maintenance", "missing"].includes(next)) {
      return refuse("I can set status to available, maintenance or missing. Only a dispatch can send a tool out.");
    }
    if (next === "available") {
      const available = Math.max(0, tool.totalQty - tool.outQty);
      if (available === 0) return refuse(`All units of ${tool.assetCode} are out on dispatch.`);
      const result = stockStatus(tool.totalQty, available);
      if (result === status && available === tool.availableQty) return refuse(`${tool.assetCode} is already ${words(status)}.`);
      return done({ status: result, available_qty: available }, [
        `Status: ${words(status)} → ${words(result)}`,
        `Available: ${tool.availableQty} → ${available}`,
      ]);
    }
    if (tool.outQty > 0) {
      return refuse(`${tool.assetCode} has ${tool.outQty} unit(s) out. Record this when the dispatch returns.`);
    }
    if (next === status) return refuse(`${tool.assetCode} is already marked ${next}.`);
    // Zero availability so a tool under maintenance or missing cannot be dispatched.
    return done(
      { status: next, available_qty: 0 },
      [`Status: ${words(status)} → ${next}`, `Available: ${tool.availableQty} → 0`],
      next === "maintenance" ? "maintenance" : "reported_missing",
    );
  }

  if (change.field === "condition") {
    const next = value.toLowerCase();
    if (!["good", "fair", "damaged"].includes(next)) return refuse("Condition must be good, fair or damaged.");
    if (next === tool.condition.toLowerCase()) return refuse(`Condition is already ${next}.`);
    return done({ condition: next }, [`Condition: ${words(tool.condition)} → ${next}`]);
  }

  if (change.field === "quantity") {
    const total = Number(value);
    if (!Number.isInteger(total) || total < 1 || total > MAX_QUANTITY) {
      return refuse(`Quantity must be a whole number from 1 to ${MAX_QUANTITY}.`);
    }
    if (total < tool.outQty) return refuse(`${tool.outQty} unit(s) are out, so the total cannot be below that.`);
    if (total === tool.totalQty) return refuse(`Quantity is already ${total}.`);
    const held = status === "maintenance" || status === "missing";
    const available = held ? 0 : total - tool.outQty;
    const updates: Partial<Record<Column, string | number>> = { total_qty: total, available_qty: available };
    if (!held) updates.status = stockStatus(total, available);
    return done(updates, [`Total: ${tool.totalQty} → ${total}`, `Available: ${tool.availableQty} → ${available}`]);
  }

  const field = TEXT_FIELDS[change.field];
  if (!value || value.length > field.max) return refuse(`${field.label} must be 1 to ${field.max} characters.`);
  const current = { name: tool.name, location: tool.location, brand: tool.brand, notes: tool.notes }[change.field];
  if (value === current) return refuse(`${field.label} is already “${value}”.`);
  return done({ [field.column]: value }, [`${field.label}: ${current || "not set"} → ${value}`]);
}

export function checkCreate(change: Extract<ToolChange, { op: "create" }>): string | null {
  const name = change.name.trim();
  if (name.length < 2 || name.length > 150) return "Tool name must be 2 to 150 characters.";
  if (!Number.isInteger(change.quantity) || change.quantity < 1 || change.quantity > MAX_QUANTITY) {
    return `Quantity must be a whole number from 1 to ${MAX_QUANTITY}.`;
  }
  if (!change.category.trim()) return "Add a category, for example “category Testing & Meters”.";
  if (change.location.length > 100) return "Location must be at most 100 characters.";
  return null;
}

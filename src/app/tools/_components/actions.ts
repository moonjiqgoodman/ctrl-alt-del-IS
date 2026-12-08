"use server";

import { revalidatePath } from "next/cache";

import type { ResultSetHeader, RowDataPacket } from "@/lib/db";
import { z } from "zod";

import { db } from "@/lib/db";

const createCategorySchema = z.object({
  name: z.string().trim().min(1, "Category name is required").max(100),
});

export async function createToolCategory(nameInput: string) {
  const parsed = createCategorySchema.safeParse({ name: nameInput });
  if (!parsed.success) {
    return {
      ok: false as const,
      error: parsed.error.issues[0]?.message ?? "Invalid category name.",
    };
  }

  const name = parsed.data.name;

  try {
    const [existing] = await db.query<RowDataPacket[]>(
      "SELECT id, name FROM tool_categories WHERE LOWER(name) = LOWER(?) LIMIT 1",
      [name],
    );

    if (existing[0]) {
      return {
        ok: true as const,
        category: { id: Number(existing[0].id), name: String(existing[0].name) },
      };
    }

    const [result] = await db.query<ResultSetHeader>("INSERT INTO tool_categories (name) VALUES (?)", [name]);

    revalidatePath("/dashboard/products");

    return {
      ok: true as const,
      category: { id: Number(result.insertId), name },
    };
  } catch (err: unknown) {
    const dbErr = err as { code?: string; message?: string };
    if (dbErr?.code === "23505") {
      return { ok: false as const, error: "That category already exists." };
    }
    return {
      ok: false as const,
      error: dbErr?.message ?? "Failed to create category.",
    };
  }
}

const createToolSchema = z.object({
  name: z.string().trim().min(1, "Tool name is required").max(120),
  sku: z
    .string()
    .trim()
    .min(1, "Tool code / SKU is required")
    .max(50)
    .regex(/^[A-Za-z0-9_-]+$/, "Use letters, numbers, hyphens, or underscores"),
  categoryId: z.coerce.number().int().positive("Select a valid category"),
  totalQty: z.coerce.number().int().min(0).max(1_000_000),
  availableQty: z.coerce.number().int().min(0).max(1_000_000),
  location: z.string().trim().max(120).optional().default(""),
  notes: z.string().trim().max(2000).optional().default(""),
});

export type CreateToolInput = z.infer<typeof createToolSchema>;

export async function createTool(input: CreateToolInput) {
  const parsed = createToolSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      error: parsed.error.issues[0]?.message ?? "Invalid tool data.",
    };
  }

  const data = parsed.data;
  const safeAvailableQty = Math.min(data.availableQty, data.totalQty);
  const autoStatus = safeAvailableQty > 0 ? "available" : "on_outstation";

  try {
    await db.execute(
      `INSERT INTO tools (
        asset_code,
        name,
        category_id,
        total_qty,
        available_qty,
        status,
        storage_location,
        notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        data.sku.toUpperCase(),
        data.name,
        data.categoryId,
        data.totalQty,
        safeAvailableQty,
        autoStatus,
        data.location || null,
        data.notes || null,
      ],
    );

    revalidatePath("/dashboard/products");
    revalidatePath("/dashboard/analytics");

    return { ok: true as const };
  } catch (err: unknown) {
    const dbErr = err as { code?: string; message?: string };
    if (dbErr?.code === "23505") {
      return { ok: false as const, error: "A tool with that code/SKU already exists." };
    }
    return {
      ok: false as const,
      error: dbErr?.message ?? "Failed to save tool to database.",
    };
  }
}

const updateToolStatusSchema = z.object({
  toolId: z.coerce.number().int().positive(),
  status: z.enum(["Maintenance", "Missing", "Normal"]),
});

export async function updateToolExceptionStatus(input: {
  toolId: string;
  status: "Maintenance" | "Missing" | "Normal";
}) {
  const parsed = updateToolStatusSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: "Invalid status update." };
  }

  const { toolId, status } = parsed.data;

  try {
    const [rows] = await db.query<RowDataPacket[]>("SELECT available_qty FROM tools WHERE id = ? LIMIT 1", [toolId]);

    if (!rows[0]) {
      return { ok: false as const, error: "Tool not found." };
    }

    const avail = Number(rows[0].available_qty ?? 0);
    const nextStatus = status === "Normal" ? (avail > 0 ? "Available" : "In Use") : status;

    // The screen uses "In Use"; the database calls that on_outstation.
    const stored = nextStatus === "In Use" ? "on_outstation" : nextStatus.toLowerCase();
    await db.execute("UPDATE tools SET status = ? WHERE id = ?", [stored, toolId]);

    revalidatePath("/dashboard/products");
    revalidatePath("/dashboard/outstation");
    revalidatePath("/dashboard/analytics");

    return { ok: true as const, status: nextStatus };
  } catch (err: unknown) {
    const dbErr = err as { message?: string };
    return {
      ok: false as const,
      error: dbErr?.message ?? "Failed to update tool status.",
    };
  }
}

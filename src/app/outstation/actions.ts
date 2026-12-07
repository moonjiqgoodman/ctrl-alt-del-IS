"use server";

import { revalidatePath } from "next/cache";

import type { ResultSetHeader, RowDataPacket } from "mysql2";

import { db } from "@/lib/db";

import { getDispatchIssues, type OutstationFormValues, type OutstationSiteOption } from "./_components/data";
import { getNextDispatchCode } from "./_lib/dispatch-code";

export async function addSiteAction(input: {
  siteName: string;
  address?: string;
  defaultPicUserId?: number | null;
}): Promise<{ ok: true; site: OutstationSiteOption } | { ok: false; error: string }> {
  const siteName = input.siteName.trim();
  const address = (input.address ?? "").trim();
  const defaultPicUserId = input.defaultPicUserId ? Number(input.defaultPicUserId) : null;

  if (!siteName) {
    return { ok: false, error: "Site name is required." };
  }

  try {
    const [result] = await db.query<ResultSetHeader>(
      `
        INSERT INTO sites (site_name, address, default_pic_user_id)
        VALUES (?, ?, ?)
        ON DUPLICATE KEY UPDATE
          id = LAST_INSERT_ID(id),
          address = IF(VALUES(address) <> '', VALUES(address), address),
          default_pic_user_id = COALESCE(VALUES(default_pic_user_id), default_pic_user_id)
      `,
      [siteName, address || null, defaultPicUserId],
    );

    const [rows] = await db.query<RowDataPacket[]>(
      `
        SELECT
          s.id,
          s.site_name,
          s.address,
          s.default_pic_user_id,
          u.name AS pic_name,
          u.email AS pic_email
        FROM sites s
        LEFT JOIN users u ON s.default_pic_user_id = u.id
        WHERE s.id = ?
        LIMIT 1
      `,
      [result.insertId],
    );

    const row = rows[0];
    revalidatePath("/outstation");

    return {
      ok: true,
      site: {
        id: String(row.id),
        siteName: String(row.site_name),
        address: row.address ? String(row.address) : "",
        defaultPicUserId: row.default_pic_user_id ? Number(row.default_pic_user_id) : null,
        picName: row.pic_name ? String(row.pic_name) : "",
        picEmail: row.pic_email ? String(row.pic_email) : "",
      },
    };
  } catch (err) {
    console.error("addSiteAction error:", err);
    return { ok: false, error: "Failed to save site to database." };
  }
}

export async function confirmDispatchAction(
  values: OutstationFormValues,
): Promise<
  | { ok: true; dispatchId: number; dispatchCode: string; nextDispatchCode: string }
  | { ok: false; error: string }
> {
  const validItems = (values.items ?? []).filter((item) => item.toolId && Number(item.quantity) > 0);

  // Same rules the form shows, re-checked on the server (the client can't be trusted)
  const issues = getDispatchIssues({ ...values, items: validItems });
  if (issues.length > 0) {
    return { ok: false, error: `${issues[0]}.` };
  }

  const conn = await db.getConnection();

  try {
    await conn.beginTransaction();

    // The code shown in the form is only a preview. The real one is generated here, inside the
    // transaction, so two people confirming at once can never end up with the same code.
    const dispatchCode = await getNextDispatchCode(conn, { lock: true });

    const fullDestination = values.siteAddress.trim()
      ? `${values.destinationSite.trim()} (${values.siteAddress.trim()})`
      : values.destinationSite.trim();

    const [dispatchRes] = await conn.query<ResultSetHeader>(
      `
        INSERT INTO outstation_dispatches (
          dispatch_code,
          project_name,
          destination,
          pic_user_id,
          approved_by,
          depart_date,
          expected_return_date,
          status,
          remarks
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'checked_out', ?)
      `,
      [
        dispatchCode,
        values.projectName.trim(),
        fullDestination,
        Number(values.picUserId),
        values.approvedByUserId ? Number(values.approvedByUserId) : null,
        values.departDate,
        values.expectedReturnDate,
        values.remarks.trim() || null,
      ],
    );

    const dispatchId = Number(dispatchRes.insertId);

    for (const item of validItems) {
      const toolId = Number(item.toolId);
      const qtyOut = Math.floor(Number(item.quantity));

      const [toolRows] = await conn.query<RowDataPacket[]>(
        `
          SELECT id, name, total_qty, available_qty, status, is_serialized
          FROM tools
          WHERE id = ?
          FOR UPDATE
        `,
        [toolId],
      );

      const tool = toolRows[0];
      if (!tool) {
        throw new Error(`Tool #${toolId} not found in database.`);
      }

      const dbToolName = String(tool.name);
      const currentAvail = Number(tool.available_qty ?? 0);
      const totalQty = Number(tool.total_qty ?? currentAvail);

      if (Number(tool.is_serialized) === 1 && qtyOut !== 1) {
        throw new Error(`${dbToolName} is a single serialized unit, so quantity must be 1.`);
      }
      if (qtyOut > currentAvail) {
        throw new Error(`Insufficient stock for ${dbToolName} (${currentAvail} available).`);
      }

      const nextAvail = currentAvail - qtyOut;
      const nextStatus = nextAvail === 0 ? "on_outstation" : nextAvail < totalQty ? "partial_out" : "available";

      await conn.query(
        `
          INSERT INTO dispatch_items (
            dispatch_id,
            tool_id,
            qty_out,
            qty_returned,
            qty_missing,
            checkout_condition,
            audit_notes,
            checked_out_at
          ) VALUES (?, ?, ?, 0, 0, 'good', ?, NOW())
        `,
        [dispatchId, toolId, qtyOut, item.notes?.trim() || null],
      );

      await conn.query(
        `
          UPDATE tools
          SET available_qty = ?, status = ?
          WHERE id = ?
        `,
        [nextAvail, nextStatus, toolId],
      );

      await conn.query(
        `
          INSERT INTO audit_logs (
            tool_id,
            dispatch_id,
            performed_by,
            action,
            qty_affected,
            previous_status,
            new_status,
            notes
          ) VALUES (?, ?, ?, 'checkout', ?, ?, ?, ?)
        `,
        [
          toolId,
          dispatchId,
          Number(values.picUserId),
          qtyOut,
          String(tool.status ?? "available"),
          nextStatus,
          `Dispatched to ${values.destinationSite.trim()} (${values.projectName.trim()})`,
        ],
      );
    }

    await conn.commit();
    revalidatePath("/outstation");
    revalidatePath("/tools");

    const nextDispatchCode = await getNextDispatchCode(db);
    return { ok: true, dispatchId, dispatchCode, nextDispatchCode };
  } catch (err) {
    await conn.rollback();
    console.error("confirmDispatchAction error:", err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to confirm dispatch.",
    };
  } finally {
    conn.release();
  }
}

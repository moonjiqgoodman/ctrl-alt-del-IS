"use server";

import { revalidatePath } from "next/cache";

import type { ResultSetHeader, RowDataPacket } from "@/lib/db";

import { db } from "@/lib/db";

interface CompanySettingRow extends RowDataPacket {
  company_name: string | null;
}

export async function getCompanyNameAction(): Promise<string> {
  try {
    const [rows] = await db.query<CompanySettingRow[]>(
      `
        SELECT company_name
        FROM system_settings
        WHERE id = 1
        LIMIT 1
      `,
    );
    const name = rows[0]?.company_name?.trim();
    return name || "IILMU Audit System";
  } catch {
    return "IILMU Audit System";
  }
}

export async function updateCompanyNameAction(
  companyName: string,
): Promise<{ ok: true; companyName: string } | { ok: false; error: string }> {
  const cleaned = companyName.trim();
  if (!cleaned) {
    return { ok: false, error: "Company name is required." };
  }

  try {
    await db.query<ResultSetHeader>(
      `
        INSERT INTO system_settings (id, company_name)
        VALUES (1, ?)
        ON CONFLICT (id) DO UPDATE SET
          company_name = EXCLUDED.company_name
      `,
      [cleaned],
    );

    revalidatePath("/", "layout");

    return { ok: true, companyName: cleaned };
  } catch (err) {
    console.error("updateCompanyNameAction error:", err);
    return { ok: false, error: "Failed to update company name in database." };
  }
}
"use server";

import { cookies } from "next/headers";
import type { RowDataPacket } from "@/lib/db";

import { db } from "@/lib/db";

export interface SidebarUser {
  id: string;
  name: string;
  email: string;
  avatar?: string | null;
  role: string;
  teamName?: string | null;
}

export async function getCurrentDbUser(): Promise<SidebarUser | null> {
  const cookieStore = await cookies();
  const sessionUserId = cookieStore.get("session_user_id")?.value?.trim();
  const sessionUserEmail = cookieStore.get("session_user_email")?.value?.trim().toLowerCase();

  if (!sessionUserId && !sessionUserEmail) {
    return null;
  }

  try {
    let rows: RowDataPacket[] = [];

    if (sessionUserId && Number.isFinite(Number(sessionUserId))) {
      const [idRows] = await db.query<RowDataPacket[]>(
        `
          SELECT
            u.id,
            u.name,
            u.email,
            u.role,
            t.name AS team_name
          FROM users u
          LEFT JOIN teams t ON u.team_id = t.id
          WHERE u.id = ?
          LIMIT 1
        `,
        [Number(sessionUserId)],
      );
      rows = idRows;
    }

    if (rows.length === 0 && sessionUserEmail) {
      const [emailRows] = await db.query<RowDataPacket[]>(
        `
          SELECT
            u.id,
            u.name,
            u.email,
            u.role,
            t.name AS team_name
          FROM users u
          LEFT JOIN teams t ON u.team_id = t.id
          WHERE LOWER(u.email) = ?
          LIMIT 1
        `,
        [sessionUserEmail],
      );
      rows = emailRows;
    }

    const row = rows[0];
    if (!row) {
      return null;
    }

    return {
      id: String(row.id),
      name: String(row.name),
      email: String(row.email),
      avatar: null,
      role: row.role ? String(row.role) : "technician",
      teamName: row.team_name ? String(row.team_name) : null,
    };
  } catch (err) {
    console.error("getCurrentDbUser error:", err);
    return null;
  }
}
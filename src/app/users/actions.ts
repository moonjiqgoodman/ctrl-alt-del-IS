"use server";

import { revalidatePath } from "next/cache";

import { db } from "@/lib/db";
import { createQrLoginToken } from "@/lib/qr-login";

import type { DbUserRole, TeamOption, UserRow } from "./_components/data";

function normalizeDbRole(raw: unknown): DbUserRole {
  return String(raw ?? "").toLowerCase() === "site_supervisor" ? "site_supervisor" : "technician";
}

function mapRoleLabel(role: DbUserRole): string {
  return role === "site_supervisor" ? "Site Supervisor" : "Technician";
}

function formatJoinedDate(raw: unknown): string {
  const date = raw ? new Date(String(raw)) : new Date();
  if (Number.isNaN(date.getTime())) {
    return "03 Dec 2026, 11:16 PM";
  }
  return date.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

export async function createTeamAction(
  teamName: string,
): Promise<{ ok: true; team: TeamOption } | { ok: false; error: string }> {
  const name = teamName.trim();
  if (!name) {
    return { ok: false, error: "Team name is required." };
  }

  try {
    const [existingRows] = (await db.query("SELECT id, name FROM teams WHERE LOWER(name) = LOWER(?) LIMIT 1", [
      name,
    ])) as [Array<Record<string, unknown>>, unknown];

    if (existingRows[0]) {
      return {
        ok: true,
        team: {
          id: String(existingRows[0].id),
          name: String(existingRows[0].name),
        },
      };
    }

    const [insertResult] = (await db.query("INSERT INTO teams (name) VALUES (?)", [name])) as [
      { insertId?: number | string },
      unknown,
    ];

    const insertedId = Number(insertResult?.insertId ?? 0);

    revalidatePath("/dashboard/users");

    return {
      ok: true,
      team: {
        id: String(insertedId),
        name,
      },
    };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === "23505") {
      return { ok: false, error: "That team already exists." };
    }
    console.error("createTeamAction error:", err);
    return { ok: false, error: "Failed to create team in database." };
  }
}

export async function assignUserTeamAction(input: {
  userId: string;
  teamId: string | null;
}): Promise<{ ok: true; teamId: string | null; teamName: string } | { ok: false; error: string }> {
  const numericUserId = Number(input.userId);
  if (!numericUserId || Number.isNaN(numericUserId)) {
    return { ok: false, error: "Invalid user ID." };
  }

  const numericTeamId = input.teamId && input.teamId !== "none" ? Number(input.teamId) : null;

  if (numericTeamId !== null && (!numericTeamId || Number.isNaN(numericTeamId))) {
    return { ok: false, error: "Invalid team ID." };
  }

  try {
    let teamName = "Unassigned";

    if (numericTeamId !== null) {
      const [teamRows] = (await db.query("SELECT id, name FROM teams WHERE id = ? LIMIT 1", [numericTeamId])) as [
        Array<Record<string, unknown>>,
        unknown,
      ];

      if (!teamRows[0]) {
        return { ok: false, error: "Selected team not found." };
      }
      teamName = String(teamRows[0].name);
    }

    await db.query("UPDATE users SET team_id = ? WHERE id = ?", [numericTeamId, numericUserId]);

    revalidatePath("/dashboard/users");

    return {
      ok: true,
      teamId: numericTeamId !== null ? String(numericTeamId) : null,
      teamName,
    };
  } catch (err: unknown) {
    console.error("assignUserTeamAction error:", err);
    return { ok: false, error: "Failed to assign team." };
  }
}

export async function createUserAction(input: {
  name: string;
  email: string;
  role: DbUserRole;
  teamId?: string | null;
}): Promise<
  | { ok: true; user: UserRow; qr: { token: string; expiresAt: number; ttlSeconds: number } }
  | { ok: false; error: string }
> {
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  const role: DbUserRole = normalizeDbRole(input.role);
  const numericTeamId = input.teamId && input.teamId !== "none" ? Number(input.teamId) : null;

  if (!name) {
    return { ok: false, error: "Name is required." };
  }
  if (!email || !email.includes("@")) {
    return { ok: false, error: "Valid email is required." };
  }

  try {
    const [insertResult] = (await db.query(
      `
        INSERT INTO users (name, email, role, team_id)
        VALUES (?, ?, ?, ?)
      `,
      [name, email, role, numericTeamId],
    )) as [{ insertId?: number | string }, unknown];

    const insertedId = Number(insertResult?.insertId ?? 0);

    const [rows] = (await db.query(
      `
        SELECT u.id, u.name, u.email, u.role, u.team_id, t.name AS team_name, u.created_at
        FROM users u
        LEFT JOIN teams t ON t.id = u.team_id
        WHERE u.id = ?
        LIMIT 1
      `,
      [insertedId],
    )) as [Array<Record<string, unknown>>, unknown];

    const row = rows[0] ?? {
      id: insertedId,
      name,
      email,
      role,
      team_id: numericTeamId,
      team_name: "Unassigned",
      created_at: new Date().toISOString(),
    };

    const dbRole = normalizeDbRole(row.role ?? role);
    const createdUser: UserRow = {
      id: String(row.id ?? insertedId),
      name: String(row.name ?? name),
      email: String(row.email ?? email),
      dbRole,
      role: mapRoleLabel(dbRole),
      teamId: row.team_id ? String(row.team_id) : null,
      team: row.team_name ? String(row.team_name) : "Unassigned",
      joinedDate: formatJoinedDate(row.created_at),
      lastActive: 0,
    };

    // Valid for 5 minutes (300 seconds) when adding a new user
    const qr5m = createQrLoginToken({
      userId: createdUser.id,
      email: createdUser.email,
      kind: "new_user_5m",
      ttlSeconds: 300,
    });

    revalidatePath("/dashboard/users");
    revalidatePath("/dashboard/outstation");
    revalidatePath("/dashboard/sites");

    return {
      ok: true,
      user: createdUser,
      qr: {
        token: qr5m.token,
        expiresAt: qr5m.expiresAt,
        ttlSeconds: 300,
      },
    };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === "23505") {
      return { ok: false, error: "A user with this email already exists." };
    }
    console.error("createUserAction error:", err);
    return { ok: false, error: "Failed to create user in database." };
  }
}

export async function issueShortQrTokenAction(userId: string): Promise<
  | { ok: true; qr: { token: string; expiresAt: number; ttlSeconds: number; email: string; name: string } }
  | { ok: false; error: string }
> {
  const numericId = Number(userId);
  if (!numericId || Number.isNaN(numericId)) {
    return { ok: false, error: "Invalid user ID." };
  }

  try {
    const [rows] = (await db.query("SELECT id, name, email FROM users WHERE id = ? LIMIT 1", [numericId])) as [
      Array<{ id: number | string; name: string; email: string }>,
      unknown,
    ];

    const user = rows[0];
    if (!user) {
      return { ok: false, error: "User not found." };
    }

    // Valid for 5 seconds when viewing QR from CRUD / table
    const qr5s = createQrLoginToken({
      userId: String(user.id),
      email: String(user.email),
      kind: "view_qr_5s",
      ttlSeconds: 5,
    });

    return {
      ok: true,
      qr: {
        token: qr5s.token,
        expiresAt: qr5s.expiresAt,
        ttlSeconds: 5,
        email: String(user.email),
        name: String(user.name),
      },
    };
  } catch (err: unknown) {
    console.error("issueShortQrTokenAction error:", err);
    return { ok: false, error: "Failed to generate QR login code." };
  }
}

export async function deleteUserAction(userId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const numericId = Number(userId);
  if (!numericId || Number.isNaN(numericId)) {
    return { ok: false, error: "Invalid user ID." };
  }

  try {
    await db.query("DELETE FROM users WHERE id = ?", [numericId]);

    revalidatePath("/dashboard/users");
    revalidatePath("/dashboard/outstation");
    revalidatePath("/dashboard/sites");

    return { ok: true };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === "23503") {
      return {
        ok: false,
        error: "Cannot delete this user because they are referenced in dispatches, sites, or audit logs.",
      };
    }
    console.error("deleteUserAction error:", err);
    return { ok: false, error: "Failed to delete user from database." };
  }
}
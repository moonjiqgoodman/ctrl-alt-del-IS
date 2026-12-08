"use server";

import { cookies } from "next/headers";

import type { RowDataPacket } from "@/lib/db";

import { db } from "@/lib/db";
import { verifyPassword } from "@/lib/password";
import { PROOF_COOKIE, sessionSecret, signProof } from "@/lib/session-signature";

interface AuthUserRow extends RowDataPacket {
  id: number | string;
  name: string;
  email: string;
  password_hash: string | null;
  role?: string | null;
}

export async function loginAction(input: {
  email: string;
  password: string;
  remember?: boolean;
}): Promise<{ ok: true; redirectTo: string } | { ok: false; error: string }> {
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  if (!email || !email.includes("@")) {
    return { ok: false, error: "Please enter a valid email address." };
  }
  if (!password || password.length < 6) {
    return { ok: false, error: "Password must be at least 6 characters." };
  }

  try {
    const [rows] = await db.query<AuthUserRow[]>(
      `
        SELECT id, name, email, password_hash, role
        FROM users
        WHERE LOWER(email) = LOWER(?)
        LIMIT 1
      `,
      [email],
    );

    const user = rows[0];
    if (!user || !verifyPassword(password, user.password_hash)) {
      return { ok: false, error: "Invalid email or password." };
    }

    const cookieStore = await cookies();
    const maxAge = input.remember ? 60 * 60 * 24 * 30 : 60 * 60 * 24;

    cookieStore.set("session_user_id", String(user.id), {
      httpOnly: false,
      sameSite: "lax",
      path: "/",
      maxAge,
    });
    cookieStore.set("session_user_email", String(user.email), {
      httpOnly: false,
      sameSite: "lax",
      path: "/",
      maxAge,
    });

    // Signed proof of this password login. Needed before the assistant will change data.
    cookieStore.set(PROOF_COOKIE, signProof(String(user.id), Date.now() + maxAge * 1000, sessionSecret()), {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge,
    });

    return { ok: true, redirectTo: "/" };
  } catch (err: unknown) {
    console.error("loginAction error:", err);
    return { ok: false, error: "Unable to sign in right now. Please try again." };
  }
}

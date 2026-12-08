// Who may change data, and the pending changes. Server only: deliberately not "use server",
// so none of this can be called from the browser.
import { cookies } from "next/headers";

import type { RowDataPacket } from "@/lib/db";

import { db } from "@/lib/db";
import { PROOF_COOKIE, sessionSecret, verifyProof } from "@/lib/session-signature";

import type { PlannedChange } from "./changes";
import { createPendingStore } from "./pending";

const globalStore = globalThis as unknown as { assistantPending?: ReturnType<typeof createPendingStore<PlannedChange>> };

export function pendingStore() {
  globalStore.assistantPending ??= createPendingStore<PlannedChange>();
  return globalStore.assistantPending;
}

export async function requireSupervisorSession(): Promise<{ id: string } | { error: string }> {
  const jar = await cookies();
  const userId = verifyProof(jar.get(PROOF_COOKIE)?.value, sessionSecret());
  // The signed id must also match the visible session, so signing out ends change rights.
  if (!userId || jar.get("session_user_id")?.value !== userId) {
    return { error: "For your security, sign out and sign in again with your email and password before making changes. QR sign-in can only view." };
  }
  // The role is read from the database every time, never from the browser.
  const [rows] = await db.query<RowDataPacket[]>("SELECT role FROM users WHERE id = ? LIMIT 1", [Number(userId)]);
  if (rows[0]?.role !== "site_supervisor") {
    return { error: "Only site supervisors can make changes. You can still ask me about status." };
  }
  return { id: userId };
}

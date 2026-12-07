"use server";

import { applyChange } from "./changes";
import { pendingStore, requireSupervisorSession } from "./supervisor";

export type ConfirmResult = { state: "again" } | { state: "done" | "failed"; message: string };

export async function confirmChange(id: string, step: 1 | 2): Promise<ConfirmResult> {
  const supervisor = await requireSupervisorSession();
  if ("error" in supervisor) return { state: "failed", message: supervisor.error };
  const store = pendingStore();
  const confirmation = store.confirm(supervisor.id, String(id), step === 2 ? 2 : 1);
  if (confirmation.step === "again") return { state: "again" };
  if (confirmation.step === "gone") {
    return { state: "failed", message: "This request has expired or was already used. Nothing was saved." };
  }
  if (!store.allowChange(supervisor.id)) {
    return { state: "failed", message: "Change limit reached (10 in 10 minutes). Nothing was saved." };
  }
  try {
    const result = await applyChange(confirmation.data, Number(supervisor.id));
    return result.ok ? { state: "done", message: result.message } : { state: "failed", message: result.error };
  } catch (err) {
    console.error("confirmChange error:", err);
    return { state: "failed", message: "The database refused the change. Nothing was saved." };
  }
}

export async function cancelChange(id: string): Promise<void> {
  const supervisor = await requireSupervisorSession();
  if (!("error" in supervisor)) pendingStore().cancel(supervisor.id, String(id));
}

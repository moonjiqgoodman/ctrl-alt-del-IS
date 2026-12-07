"use server";

import { cookies } from "next/headers";

import { PROOF_COOKIE } from "@/lib/session-signature";

export async function endSessionProof(): Promise<void> {
  (await cookies()).delete(PROOF_COOKIE);
}

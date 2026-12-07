// Proof that a session was created by a real password login, so it cannot be forged
// by editing the session_user_id cookie. Server only.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const PROOF_COOKIE = "session_proof";

const store = globalThis as unknown as { sessionSecret?: string };

// Without SESSION_SECRET a random one is made per server start. Nothing is hard-coded.
export function sessionSecret(): string {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  store.sessionSecret ??= randomBytes(32).toString("hex");
  return store.sessionSecret;
}

const mac = (payload: string, secret: string) => createHmac("sha256", secret).update(payload).digest("base64url");

export function signProof(userId: string, expiresAt: number, secret: string): string {
  const payload = `${userId}.${expiresAt}`;
  return `${payload}.${mac(payload, secret)}`;
}

/** Returns the signed user id, or null if the proof is missing, altered or expired. */
export function verifyProof(proof: string | undefined, secret: string, now = Date.now()): string | null {
  const [userId, expiresAt, signature, extra] = (proof ?? "").split(".");
  if (!userId || !expiresAt || !signature || extra !== undefined) return null;
  const expected = Buffer.from(mac(`${userId}.${expiresAt}`, secret));
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return Number(expiresAt) > now ? userId : null;
}

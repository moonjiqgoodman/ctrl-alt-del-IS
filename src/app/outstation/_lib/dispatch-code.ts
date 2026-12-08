import type { RowDataPacket } from "@/lib/db";
import type { PoolConnection } from "@/lib/db";

/**
 * Next free code like OUT-2026-004, based on the highest existing sequence for the year
 * (not COUNT(*), which breaks as soon as a row is deleted).
 * Pass the transaction connection and it locks the matching rows, so two people
 * confirming at the same time cannot be given the same code.
 */
export async function getNextDispatchCode(
  conn: Pick<PoolConnection, "query">,
  options: { lock?: boolean; year?: number } = {},
) {
  const year = options.year ?? new Date().getFullYear();
  const prefix = `OUT-${year}-`;
  // Held until the transaction ends, so codes are handed out one at a time.
  if (options.lock) await conn.query("SELECT pg_advisory_xact_lock(hashtext('dispatch_code'))");
  const [rows] = await conn.query<RowDataPacket[]>(
    `
      SELECT COALESCE(MAX(CAST(SUBSTRING(dispatch_code FROM CAST(? AS INTEGER)) AS INTEGER)), 0) AS max_seq
      FROM outstation_dispatches
      WHERE dispatch_code LIKE ? AND SUBSTRING(dispatch_code FROM CAST(? AS INTEGER)) ~ '^[0-9]+$'
    `,
    [prefix.length + 1, `${prefix}%`, prefix.length + 1],
  );
  const next = Number(rows[0]?.max_seq ?? 0) + 1;
  return `${prefix}${String(next).padStart(3, "0")}`;
}

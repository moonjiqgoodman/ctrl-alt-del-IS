import type { RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";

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
  const [rows] = await conn.query<RowDataPacket[]>(
    `
      SELECT COALESCE(MAX(CAST(SUBSTRING(dispatch_code, ?) AS UNSIGNED)), 0) AS max_seq
      FROM outstation_dispatches
      WHERE dispatch_code LIKE ?
      ${options.lock ? "FOR UPDATE" : ""}
    `,
    [prefix.length + 1, `${prefix}%`],
  );
  const next = Number(rows[0]?.max_seq ?? 0) + 1;
  return `${prefix}${String(next).padStart(3, "0")}`;
}

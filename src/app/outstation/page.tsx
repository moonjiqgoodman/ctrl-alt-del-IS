import type { RowDataPacket } from "mysql2";
import type { Metadata } from "next";

import { db } from "@/lib/db";

import { format } from "date-fns";

import type {
  OutstationOutstandingTrip,
  OutstationSiteOption,
  OutstationToolOption,
  OutstationUserOption,
} from "./_components/data";
import { Outstation } from "./_components/outstation";
import { getNextDispatchCode } from "./_lib/dispatch-code";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Outstation Tool Dispatch",
  description: "Tick tools from database inventory, select site and PIC, and record outstation checkout.",
};

interface ToolDbRow extends RowDataPacket {
  id: number | string;
  name: string;
  asset_code: string;
  category_name: string | null;
  available_qty: number;
  total_qty: number;
  is_serialized: number | null;
}

interface OutstandingDbRow extends RowDataPacket {
  tool_id: number | string;
  dispatch_code: string;
  expected_return_date: Date | string;
  qty_open: number;
}

interface UserDbRow extends RowDataPacket {
  id: number;
  name: string;
  email: string;
  role: string;
}

interface SiteDbRow extends RowDataPacket {
  id: number | string;
  site_name: string;
  address: string | null;
  default_pic_user_id: number | null;
  pic_name: string | null;
  pic_email: string | null;
}

export default async function Page() {
  const [toolRows] = await db.query<ToolDbRow[]>(`
    SELECT
      t.id,
      t.name,
      t.asset_code,
      c.name AS category_name,
      t.available_qty,
      t.total_qty,
      t.is_serialized
    FROM tools t
    LEFT JOIN tool_categories c ON t.category_id = c.id
    ORDER BY t.id ASC
  `);

  // Units that are still out on an open dispatch, so the list can say who has them and when they are due
  const [outstandingRows] = await db.query<OutstandingDbRow[]>(`
    SELECT
      di.tool_id,
      d.dispatch_code,
      d.expected_return_date,
      CAST(di.qty_out AS SIGNED) - CAST(di.qty_returned AS SIGNED) - CAST(di.qty_missing AS SIGNED) AS qty_open
    FROM dispatch_items di
    JOIN outstation_dispatches d ON d.id = di.dispatch_id
    WHERE d.status <> 'completed'
      AND CAST(di.qty_out AS SIGNED) - CAST(di.qty_returned AS SIGNED) - CAST(di.qty_missing AS SIGNED) > 0
    ORDER BY d.expected_return_date ASC
  `);
  const outstandingByTool = new Map<string, OutstationOutstandingTrip[]>();
  for (const row of outstandingRows) {
    const key = String(row.tool_id);
    const list = outstandingByTool.get(key) ?? [];
    list.push({
      dispatchCode: String(row.dispatch_code),
      expectedReturnDate: format(new Date(row.expected_return_date), "yyyy-MM-dd"),
      qty: Number(row.qty_open),
    });
    outstandingByTool.set(key, list);
  }

  const [userRows] = await db.query<UserDbRow[]>(`
    SELECT id, name, email, role
    FROM users
    ORDER BY id ASC
  `);

  let sites: OutstationSiteOption[] = [];
  try {
    const [siteRows] = await db.query<SiteDbRow[]>(`
      SELECT
        s.id,
        s.site_name,
        s.address,
        s.default_pic_user_id,
        u.name AS pic_name,
        u.email AS pic_email
      FROM sites s
      LEFT JOIN users u ON s.default_pic_user_id = u.id
      ORDER BY s.site_name ASC
    `);
    sites = siteRows.map((row) => ({
      id: String(row.id),
      siteName: String(row.site_name),
      address: row.address ? String(row.address) : "",
      defaultPicUserId: row.default_pic_user_id ? Number(row.default_pic_user_id) : null,
      picName: row.pic_name ? String(row.pic_name) : "",
      picEmail: row.pic_email ? String(row.pic_email) : "",
    }));
  } catch {
    const [fallbackRows] = await db.query<RowDataPacket[]>(`
      SELECT DISTINCT destination AS site_name
      FROM outstation_dispatches
      ORDER BY destination ASC
    `);
    sites = fallbackRows.map((row, idx) => ({
      id: `dest-${idx + 1}`,
      siteName: String(row.site_name),
      address: "",
      defaultPicUserId: null,
      picName: "",
      picEmail: "",
    }));
  }

  const nextDispatchCode = await getNextDispatchCode(db);

  const tools: OutstationToolOption[] = toolRows.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    assetCode: String(row.asset_code),
    category: String(row.category_name ?? "Uncategorized"),
    availableQty: Number(row.available_qty ?? 0),
    totalQty: Number(row.total_qty ?? row.available_qty ?? 0),
    isSerialized: row.is_serialized === null ? true : Number(row.is_serialized) === 1,
    outstanding: outstandingByTool.get(String(row.id)) ?? [],
  }));

  const users: OutstationUserOption[] = userRows.map((row) => ({
    id: Number(row.id),
    name: String(row.name),
    email: String(row.email),
    role: String(row.role),
  }));

  return (
    <div className="flex flex-col gap-6">
      <Outstation initialTools={tools} initialSites={sites} users={users} nextDispatchCode={nextDispatchCode} />
    </div>
  );
}

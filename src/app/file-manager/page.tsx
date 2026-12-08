import type { Metadata } from "next";
import type { RowDataPacket } from "@/lib/db";

import { db } from "@/lib/db";

import {
  type DispatchPdfDocument,
  type DispatchSlipItem,
  type FileManagerFile,
  type FileManagerFolder,
  type FileManagerView,
} from "./_components/data";
import { FileManagerClient } from "./_components/file-manager-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "File Manager",
  description: "View site issue files, dispatch PDFs, and audit logs.",
  alternates: {
    canonical: "/dashboard/file-manager",
  },
};

interface PageProps {
  searchParams: Promise<{ view?: string | string[] }>;
}

interface SiteProblemRow extends RowDataPacket {
  id: number | string;
  site_name: string;
  problem_title: string;
  reason: string | null;
  image_url: string | null;
  pic_name: string | null;
  created_at: string | Date | null;
}

interface DispatchRow extends RowDataPacket {
  id: number | string;
  dispatch_code: string;
  project_name: string;
  destination: string;
  status: string | null;
  depart_date: string | Date | null;
  expected_return_date: string | Date | null;
  actual_return_date: string | Date | null;
  remarks: string | null;
  pic_name: string | null;
  approver_name: string | null;
  updated_at: string | Date | null;
}

interface DispatchItemRow extends RowDataPacket {
  dispatch_id: number | string;
  asset_code: string;
  tool_name: string;
  qty_out: number;
  qty_returned: number;
  qty_missing: number;
  checkout_condition: string | null;
  return_condition: string | null;
}

interface AuditLogRow extends RowDataPacket {
  id: number | string;
  asset_code: string;
  tool_name: string;
  action: string;
  notes: string | null;
  performed_by_name: string | null;
  created_at: string | Date | null;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "SY";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatDateLabel(value: string | Date | null): string {
  if (!value) return "—";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export default async function Page({ searchParams }: PageProps) {
  const { view } = await searchParams;
  const initialView: FileManagerView = view === "list" ? "list" : "grid";

  const [problemRows] = await db.query<SiteProblemRow[]>(`
    SELECT
      sp.id,
      s.site_name,
      sp.problem_title,
      sp.reason,
      sp.image_url,
      u.name AS pic_name,
      sp.created_at
    FROM site_problems sp
    INNER JOIN sites s ON sp.site_id = s.id
    LEFT JOIN users u ON s.default_pic_user_id = u.id
    ORDER BY sp.id DESC
  `);

  const [dispatchRows] = await db.query<DispatchRow[]>(`
    SELECT
      d.id,
      d.dispatch_code,
      d.project_name,
      d.destination,
      d.status,
      d.depart_date,
      d.expected_return_date,
      d.actual_return_date,
      d.remarks,
      pic.name AS pic_name,
      app.name AS approver_name,
      d.updated_at
    FROM outstation_dispatches d
    LEFT JOIN users pic ON d.pic_user_id = pic.id
    LEFT JOIN users app ON d.approved_by = app.id
    ORDER BY d.id DESC
  `);

  const [dispatchItemRows] = await db.query<DispatchItemRow[]>(`
    SELECT
      di.dispatch_id,
      t.asset_code,
      t.name AS tool_name,
      di.qty_out,
      di.qty_returned,
      di.qty_missing,
      di.checkout_condition,
      di.return_condition
    FROM dispatch_items di
    INNER JOIN tools t ON di.tool_id = t.id
    ORDER BY di.id ASC
  `);

  const [logRows] = await db.query<AuditLogRow[]>(`
    SELECT
      al.id,
      t.asset_code,
      t.name AS tool_name,
      al.action,
      al.notes,
      u.name AS performed_by_name,
      al.created_at
    FROM audit_logs al
    INNER JOIN tools t ON al.tool_id = t.id
    LEFT JOIN users u ON al.performed_by = u.id
    ORDER BY al.id DESC
  `);

  const itemsByDispatch = new Map<string, DispatchSlipItem[]>();
  for (const item of dispatchItemRows) {
    const key = String(item.dispatch_id);
    const list = itemsByDispatch.get(key) ?? [];
    list.push({
      assetCode: String(item.asset_code),
      toolName: String(item.tool_name),
      qtyOut: Number(item.qty_out ?? 0),
      qtyReturned: Number(item.qty_returned ?? 0),
      qtyMissing: Number(item.qty_missing ?? 0),
      checkoutCondition: String(item.checkout_condition ?? "good"),
      returnCondition: item.return_condition ? String(item.return_condition) : null,
    });
    itemsByDispatch.set(key, list);
  }

  const issueFiles: FileManagerFile[] = problemRows.map((row) => {
    const owner = row.pic_name ? String(row.pic_name) : "System";
    const imageUrl = row.image_url ? String(row.image_url) : undefined;
    const rawFileName = imageUrl ? imageUrl.split("/").pop() || `${row.site_name}.png` : `${row.site_name}.png`;

    return {
      id: `issue-${row.id}`,
      folderId: "site-issues",
      name: rawFileName,
      kind: "design",
      size: "Image",
      owner,
      ownerInitials: getInitials(owner),
      modifiedAt: formatDateLabel(row.created_at),
      shared: true,
      starred: false,
      previewUrl: imageUrl,
      details: `${String(row.site_name)} — ${String(row.problem_title)}${row.reason ? ` (${String(row.reason)})` : ""}`,
    };
  });

  const dispatchFiles: FileManagerFile[] = dispatchRows.map((row) => {
    const owner = row.pic_name ? String(row.pic_name) : "System";
    const pdfDoc: DispatchPdfDocument = {
      dispatchCode: String(row.dispatch_code),
      projectName: String(row.project_name),
      destination: String(row.destination),
      picName: owner,
      approvedByName: row.approver_name ? String(row.approver_name) : "—",
      departDate: formatDateLabel(row.depart_date),
      expectedReturnDate: formatDateLabel(row.expected_return_date),
      actualReturnDate: formatDateLabel(row.actual_return_date),
      status: String(row.status ?? "draft"),
      remarks: row.remarks ? String(row.remarks) : "—",
      items: itemsByDispatch.get(String(row.id)) ?? [],
    };

    return {
      id: `dispatch-${row.id}`,
      folderId: "outstation-dispatches",
      name: `${String(row.dispatch_code)}_${String(row.project_name)}.pdf`,
      kind: "pdf",
      size: String(row.status ?? "draft"),
      owner,
      ownerInitials: getInitials(owner),
      modifiedAt: formatDateLabel(row.updated_at),
      shared: true,
      starred: false,
      details: `Destination: ${String(row.destination)} · Status: ${String(row.status ?? "draft")}`,
      pdfDoc,
    };
  });

  const auditFiles: FileManagerFile[] = logRows.map((row) => {
    const owner = row.performed_by_name ? String(row.performed_by_name) : "System";
    return {
      id: `audit-${row.id}`,
      folderId: "audit-logs",
      name: `${String(row.asset_code)}_${String(row.action)}.xlsx`,
      kind: "spreadsheet",
      size: String(row.tool_name),
      owner,
      ownerInitials: getInitials(owner),
      modifiedAt: formatDateLabel(row.created_at),
      shared: false,
      starred: false,
      details: `${String(row.tool_name)} (${String(row.action)})${row.notes ? ` — ${String(row.notes)}` : ""}`,
    };
  });

  const files: FileManagerFile[] = [...issueFiles, ...dispatchFiles, ...auditFiles];

  const folders: FileManagerFolder[] = [
    {
      id: "site-issues",
      name: "Site Issues",
      fileCount: issueFiles.length,
      size: `${issueFiles.length} files`,
      updatedAt: issueFiles[0]?.modifiedAt ?? "—",
    },
    {
      id: "outstation-dispatches",
      name: "Outstation Dispatches",
      fileCount: dispatchFiles.length,
      size: `${dispatchFiles.length} files`,
      updatedAt: dispatchFiles[0]?.modifiedAt ?? "—",
    },
    {
      id: "audit-logs",
      name: "Audit Logs",
      fileCount: auditFiles.length,
      size: `${auditFiles.length} files`,
      updatedAt: auditFiles[0]?.modifiedAt ?? "—",
    },
  ];

  return <FileManagerClient folders={folders} files={files} initialView={initialView} />;
}
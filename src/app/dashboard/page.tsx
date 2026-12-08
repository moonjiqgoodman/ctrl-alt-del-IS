import Link from "next/link";

import { FolderOpen, MapPin, Truck } from "lucide-react";
import type { Metadata } from "next";
import type { RowDataPacket } from "@/lib/db";

import { Button } from "@/components/ui/button";
import { db } from "@/lib/db";

import { AssignmentStatus, type CategoryChartDatum } from "./_components/assignment-status";
import { ClassSchedule, type DashboardDispatchRow } from "./_components/class-schedule";
import { type DashboardKpis, KpiCards } from "./_components/kpi-cards";
import { PerformanceHighlights, type ToolHighlightItem } from "./_components/performance-highlights";
import { type DashboardSiteItem, UpcomingEvents } from "./_components/upcoming-events";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Dashboard — IILMU Audit System",
  description: "Overview of tool inventory, outstation dispatches, sites, and audit logs.",
};

interface ToolSummaryRow extends RowDataPacket {
  id: number;
  asset_code: string;
  name: string;
  category_name: string | null;
  total_qty: number;
  available_qty: number;
  status: string;
  storage_location: string | null;
}

interface DispatchSummaryRow extends RowDataPacket {
  id: number;
  dispatch_code: string;
  project_name: string;
  destination: string;
  pic_name: string | null;
  depart_date: string | Date | null;
  expected_return_date: string | Date | null;
  status: string | null;
}

interface SiteSummaryRow extends RowDataPacket {
  id: number;
  site_name: string;
  status: "complete" | "incomplete";
  incomplete_reason: string | null;
  problem_title: string | null;
  updated_at: string | Date | null;
}

function formatShortDate(val: string | Date | null): string {
  if (!val) return "—";
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "TL";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default async function Page() {
  const [toolRows] = await db.query<ToolSummaryRow[]>(`
    SELECT
      t.id,
      t.asset_code,
      t.name,
      c.name AS category_name,
      t.total_qty,
      t.available_qty,
      t.status,
      t.storage_location
    FROM tools t
    LEFT JOIN tool_categories c ON t.category_id = c.id
    ORDER BY t.id ASC
  `);

  const [dispatchRows] = await db.query<DispatchSummaryRow[]>(`
    SELECT
      d.id,
      d.dispatch_code,
      d.project_name,
      d.destination,
      u.name AS pic_name,
      d.depart_date,
      d.expected_return_date,
      d.status
    FROM outstation_dispatches d
    LEFT JOIN users u ON d.pic_user_id = u.id
    ORDER BY d.id DESC
    LIMIT 6
  `);

  const [allDispatchCountRows] = await db.query<RowDataPacket[]>(
    `SELECT
      COUNT(*) AS total_count,
      SUM(CASE WHEN status IN ('checked_out', 'partially_returned', 'overdue') THEN 1 ELSE 0 END) AS active_count
     FROM outstation_dispatches`,
  );

  const [siteRows] = await db.query<SiteSummaryRow[]>(`
    SELECT
      s.id,
      s.site_name,
      s.status,
      s.incomplete_reason,
      s.problem_title,
      s.updated_at
    FROM sites s
    ORDER BY s.id ASC
  `);

  const [auditCountRows] = await db.query<RowDataPacket[]>("SELECT COUNT(*) AS cnt FROM audit_logs");

  const totalUnits = toolRows.reduce((sum, t) => sum + Number(t.total_qty ?? 0), 0);
  const availableUnits = toolRows.reduce((sum, t) => sum + Number(t.available_qty ?? 0), 0);
  const totalDispatches = Number(allDispatchCountRows[0]?.total_count ?? dispatchRows.length);
  const activeDispatches = Number(allDispatchCountRows[0]?.active_count ?? 0);
  const incompleteSites = siteRows.filter((s) => s.status === "incomplete").length;
  const auditLogsCount = Number(auditCountRows[0]?.cnt ?? 0);

  const kpis: DashboardKpis = {
    totalTools: toolRows.length,
    totalUnits,
    availableUnits,
    activeDispatches,
    totalDispatches,
    totalSites: siteRows.length,
    incompleteSites,
    auditLogsCount,
  };

  const categoryMap = new Map<string, CategoryChartDatum>();
  for (const t of toolRows) {
    const cat = String(t.category_name ?? "Uncategorized");
    const entry = categoryMap.get(cat) ?? {
      categoryName: cat,
      available: 0,
      outstation: 0,
      issues: 0,
    };
    const total = Number(t.total_qty ?? 0);
    const avail = Number(t.available_qty ?? 0);
    const outQty = Math.max(0, total - avail);

    if (t.status === "maintenance" || t.status === "missing") {
      entry.issues += Math.max(1, outQty || total);
    } else {
      entry.available += avail;
      entry.outstation += outQty;
    }
    categoryMap.set(cat, entry);
  }
  const categoryChartData = Array.from(categoryMap.values());

  const dispatches: DashboardDispatchRow[] = dispatchRows.map((d) => ({
    id: Number(d.id),
    dispatchCode: String(d.dispatch_code),
    projectName: String(d.project_name),
    destination: String(d.destination),
    picName: d.pic_name ? String(d.pic_name) : "Unassigned",
    departDate: formatShortDate(d.depart_date),
    expectedReturnDate: formatShortDate(d.expected_return_date),
    status: String(d.status ?? "draft"),
  }));

  const toolHighlights: ToolHighlightItem[] = toolRows.map((t) => {
    const total = Math.max(1, Number(t.total_qty ?? 1));
    const avail = Math.max(0, Number(t.available_qty ?? 0));
    const availablePct = Math.min(100, Math.round((avail / total) * 100));
    return {
      assetCode: String(t.asset_code),
      start: 0,
      duration: availablePct,
      toolName: String(t.name),
      availablePct,
      storageLocation: String(t.storage_location ?? "Main Store"),
      status: String(t.status ?? "available"),
      initials: getInitials(String(t.name)),
    };
  });

  const siteItems: DashboardSiteItem[] = siteRows.map((s) => ({
    id: Number(s.id),
    siteName: String(s.site_name),
    status: s.status === "incomplete" ? "incomplete" : "complete",
    detail:
      s.status === "incomplete"
        ? String(s.incomplete_reason || s.problem_title || "Issue reported")
        : "Site ready / complete",
    updatedAt: s.updated_at,
  }));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1">
          <h1 className="text-3xl tracking-tight">IILMU Audit Dashboard</h1>
          <p className="text-muted-foreground text-sm">
            Live overview of tools, outstation dispatches, sites, and audit logs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 lg:w-fit">
          <Button size="sm" asChild>
            <Link href="/outstation">
              <Truck />
              Outstation Dispatch
            </Link>
          </Button>
          <Button size="sm" variant="outline" asChild>
            <Link href="/sites">
              <MapPin />
              Sites
            </Link>
          </Button>
          <Button size="sm" variant="outline" asChild>
            <Link href="/file-manager">
              <FolderOpen />
              File Manager
            </Link>
          </Button>
        </div>
      </div>

      <KpiCards kpis={kpis} />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-5">
          <ClassSchedule dispatches={dispatches} />
        </div>
        <div className="xl:col-span-7">
          <AssignmentStatus data={categoryChartData} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-8">
          <PerformanceHighlights items={toolHighlights} />
        </div>
        <div className="xl:col-span-4">
          <UpcomingEvents sites={siteItems} />
        </div>
      </div>
    </div>
  );
}
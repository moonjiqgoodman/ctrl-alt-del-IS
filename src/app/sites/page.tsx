import type { RowDataPacket } from "@/lib/db";
import type { Metadata } from "next";

import { db } from "@/lib/db";

import type { SiteProblem, SiteRecord, SiteUserOption } from "./_components/data";
import { SitesClient } from "./_components/sites-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sites",
  description: "Manage outstation sites, completion status, and multiple problems for incomplete sites.",
};

interface SiteRow extends RowDataPacket {
  id: number | string;
  site_name: string;
  address: string | null;
  default_pic_user_id: number | null;
  pic_name: string | null;
  status: string | null;
  incomplete_reason: string | null;
  updated_at: string | Date | null;
}

interface ProblemRow extends RowDataPacket {
  id: number | string;
  site_id: number | string;
  problem_title: string;
  reason: string | null;
  image_url: string | null;
}

interface UserRow extends RowDataPacket {
  id: number;
  name: string;
  role: string;
}

export default async function Page() {
  const [siteRows] = await db.query<SiteRow[]>(`
    SELECT
      s.id,
      s.site_name,
      s.address,
      s.default_pic_user_id,
      u.name AS pic_name,
      s.status,
      s.incomplete_reason,
      s.updated_at
    FROM sites s
    LEFT JOIN users u ON s.default_pic_user_id = u.id
    ORDER BY s.id DESC
  `);

  const [problemRows] = await db.query<ProblemRow[]>(`
    SELECT id, site_id, problem_title, reason, image_url
    FROM site_problems
    ORDER BY id ASC
  `);

  const [userRows] = await db.query<UserRow[]>(`
    SELECT id, name, role
    FROM users
    ORDER BY id ASC
  `);

  const problemsBySite = new Map<string, SiteProblem[]>();
  for (const p of problemRows) {
    const key = String(p.site_id);
    const list = problemsBySite.get(key) ?? [];
    list.push({
      id: String(p.id),
      problemTitle: String(p.problem_title),
      reason: p.reason ? String(p.reason) : "",
      imageUrl: p.image_url ? String(p.image_url) : "",
    });
    problemsBySite.set(key, list);
  }

  const sites: SiteRecord[] = siteRows.map((row) => {
    const id = String(row.id);
    const problems = problemsBySite.get(id) ?? [];
    const first = problems[0];

    return {
      id,
      siteName: String(row.site_name),
      address: row.address ? String(row.address) : "",
      defaultPicUserId: row.default_pic_user_id ? Number(row.default_pic_user_id) : null,
      picName: row.pic_name ? String(row.pic_name) : "Unassigned",
      status: row.status === "incomplete" ? "incomplete" : "complete",
      incompleteReason: row.incomplete_reason ? String(row.incomplete_reason) : first?.reason ?? "",
      problemTitle: first?.problemTitle ?? "",
      problemImageUrl: first?.imageUrl ?? "",
      problems,
      updatedAt: row.updated_at ? String(row.updated_at) : "",
    };
  });

  const users: SiteUserOption[] = userRows.map((row) => ({
    id: Number(row.id),
    name: String(row.name),
    role: String(row.role),
  }));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl leading-none font-medium tracking-tight">Sites</h1>
        <p className="text-muted-foreground text-sm">
          Add sites and track whether each site is Complete or Incomplete with one or more documented problems.
        </p>
      </div>

      <SitesClient initialSites={sites} users={users} />
    </div>
  );
}
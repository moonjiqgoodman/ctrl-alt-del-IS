"use server";

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { revalidatePath } from "next/cache";

import type { PoolConnection, ResultSetHeader, RowDataPacket } from "@/lib/db";

import { db } from "@/lib/db";

import type { SiteProblem, SiteRecord, SiteStatus } from "./_components/data";

const ALLOWED_IMAGE_TYPES = new Map<string, string>([
  ["image/jpeg", ".jpg"],
  ["image/png", ".png"],
  ["image/webp", ".webp"],
  ["image/gif", ".gif"],
]);

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5MB

interface IncomingProblemPayload {
  id?: string;
  problemTitle: string;
  reason: string;
  existingImageUrl?: string;
  file?: File | null;
}

async function saveProblemImage(file: File | null | undefined): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  if (!file || file.size === 0) {
    return { ok: true, url: "" };
  }

  const ext = ALLOWED_IMAGE_TYPES.get(file.type);
  if (!ext) {
    return { ok: false, error: "Only JPG, PNG, WEBP, or GIF images are allowed." };
  }

  if (file.size > MAX_IMAGE_BYTES) {
    return { ok: false, error: "Problem image must be 5MB or smaller." };
  }

  const uploadDir = path.join(process.cwd(), "public", "uploads", "site-issues");
  await mkdir(uploadDir, { recursive: true });

  const safeBase = path
    .basename(file.name, path.extname(file.name))
    .replace(/[^a-zA-Z0-9-_]/g, "_")
    .slice(0, 40);
  const fileName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeBase || "issue"}${ext}`;
  const filePath = path.join(uploadDir, fileName);

  const buffer = Buffer.from(await file.arrayBuffer());
  await writeFile(filePath, buffer);

  return { ok: true, url: `/uploads/site-issues/${fileName}` };
}

function parseProblemsFromFormData(formData: FormData): IncomingProblemPayload[] {
  const rawJson = String(formData.get("problemsJson") ?? "[]");
  let parsed: Array<{ id?: string; problemTitle?: string; reason?: string; existingImageUrl?: string }> = [];
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    parsed = [];
  }

  return parsed.map((item, index) => {
    const maybeFile = formData.get(`problemImage_${index}`);
    const file = maybeFile instanceof File && maybeFile.size > 0 ? maybeFile : null;
    return {
      id: item.id,
      problemTitle: String(item.problemTitle ?? "").trim(),
      reason: String(item.reason ?? "").trim(),
      existingImageUrl: String(item.existingImageUrl ?? "").trim(),
      file,
    };
  });
}

async function loadSiteRecord(siteId: number): Promise<SiteRecord> {
  const [rows] = await db.query<RowDataPacket[]>(
    `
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
      WHERE s.id = ?
      LIMIT 1
    `,
    [siteId],
  );

  const [problemRows] = await db.query<RowDataPacket[]>(
    `
      SELECT id, problem_title, reason, image_url
      FROM site_problems
      WHERE site_id = ?
      ORDER BY id ASC
    `,
    [siteId],
  );

  const problems: SiteProblem[] = problemRows.map((p) => ({
    id: String(p.id),
    problemTitle: String(p.problem_title),
    reason: p.reason ? String(p.reason) : "",
    imageUrl: p.image_url ? String(p.image_url) : "",
  }));

  const row = rows[0];
  const first = problems[0];

  return {
    id: String(row.id),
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
}

async function replaceSiteProblems(
  conn: PoolConnection,
  siteId: number,
  resolvedProblems: Array<{ problemTitle: string; reason: string; imageUrl: string }>,
) {
  await conn.query("DELETE FROM site_problems WHERE site_id = ?", [siteId]);
  for (const p of resolvedProblems) {
    await conn.query(
      `
        INSERT INTO site_problems (site_id, problem_title, reason, image_url)
        VALUES (?, ?, ?, ?)
      `,
      [siteId, p.problemTitle, p.reason, p.imageUrl],
    );
  }
}

export async function createSiteAction(
  formData: FormData,
): Promise<{ ok: true; site: SiteRecord } | { ok: false; error: string }> {
  const siteName = String(formData.get("siteName") ?? "").trim();
  const address = String(formData.get("address") ?? "").trim();
  const rawPic = String(formData.get("defaultPicUserId") ?? "").trim();
  const defaultPicUserId = rawPic ? Number(rawPic) : null;
  const status: SiteStatus = formData.get("status") === "incomplete" ? "incomplete" : "complete";
  const incomingProblems = status === "incomplete" ? parseProblemsFromFormData(formData) : [];

  if (!siteName) {
    return { ok: false, error: "Site name is required." };
  }

  if (status === "incomplete") {
    if (incomingProblems.length === 0) {
      return { ok: false, error: "At least one problem is required when status is Incomplete." };
    }
    for (let i = 0; i < incomingProblems.length; i++) {
      const p = incomingProblems[i];
      if (!p.problemTitle) {
        return { ok: false, error: `Problem #${i + 1}: Problem title is required.` };
      }
      if (!p.reason) {
        return { ok: false, error: `Problem #${i + 1}: Reason is required.` };
      }
      if (!p.file && !p.existingImageUrl) {
        return { ok: false, error: `Problem #${i + 1}: Problem image is required.` };
      }
    }
  }

  const resolvedProblems: Array<{ problemTitle: string; reason: string; imageUrl: string }> = [];
  for (const p of incomingProblems) {
    let imageUrl = p.existingImageUrl ?? "";
    if (p.file) {
      const saved = await saveProblemImage(p.file);
      if (!saved.ok) return saved;
      imageUrl = saved.url;
    }
    resolvedProblems.push({
      problemTitle: p.problemTitle,
      reason: p.reason,
      imageUrl,
    });
  }

  const combinedReason =
    status === "incomplete"
      ? resolvedProblems.map((p) => `${p.problemTitle}: ${p.reason}`).join(" | ")
      : null;

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    const [result] = await conn.query<ResultSetHeader>(
      `
        INSERT INTO sites (
          site_name,
          address,
          default_pic_user_id,
          status,
          incomplete_reason
        ) VALUES (?, ?, ?, ?, ?)
      `,
      [siteName, address || null, defaultPicUserId, status, combinedReason],
    );

    const newSiteId = Number(result.insertId);
    if (status === "incomplete") {
      await replaceSiteProblems(conn, newSiteId, resolvedProblems);
    }

    await conn.commit();

    const site = await loadSiteRecord(newSiteId);
    revalidatePath("/sites");
    revalidatePath("/dashboard/sites");
    revalidatePath("/outstation");
    revalidatePath("/dashboard/outstation");

    return { ok: true, site };
  } catch (err: unknown) {
    await conn.rollback();
    const code = (err as { code?: string })?.code;
    if (code === "23505") {
      return { ok: false, error: "A site with this name already exists." };
    }
    console.error("createSiteAction error:", err);
    return { ok: false, error: "Failed to save site to database." };
  } finally {
    conn.release();
  }
}

export async function updateSiteStatusAction(
  formData: FormData,
): Promise<{ ok: true; site: SiteRecord } | { ok: false; error: string }> {
  const siteId = Number(String(formData.get("id") ?? "").trim());
  const status: SiteStatus = formData.get("status") === "incomplete" ? "incomplete" : "complete";
  const incomingProblems = status === "incomplete" ? parseProblemsFromFormData(formData) : [];

  if (!siteId) {
    return { ok: false, error: "Invalid site ID." };
  }

  if (status === "incomplete") {
    if (incomingProblems.length === 0) {
      return { ok: false, error: "At least one problem is required when marking a site as Incomplete." };
    }
    for (let i = 0; i < incomingProblems.length; i++) {
      const p = incomingProblems[i];
      if (!p.problemTitle) {
        return { ok: false, error: `Problem #${i + 1}: Problem title is required.` };
      }
      if (!p.reason) {
        return { ok: false, error: `Problem #${i + 1}: Reason is required.` };
      }
      if (!p.file && !p.existingImageUrl) {
        return { ok: false, error: `Problem #${i + 1}: Problem image is required.` };
      }
    }
  }

  const resolvedProblems: Array<{ problemTitle: string; reason: string; imageUrl: string }> = [];
  for (const p of incomingProblems) {
    let imageUrl = p.existingImageUrl ?? "";
    if (p.file) {
      const saved = await saveProblemImage(p.file);
      if (!saved.ok) return saved;
      imageUrl = saved.url;
    }
    resolvedProblems.push({
      problemTitle: p.problemTitle,
      reason: p.reason,
      imageUrl,
    });
  }

  const combinedReason =
    status === "incomplete"
      ? resolvedProblems.map((p) => `${p.problemTitle}: ${p.reason}`).join(" | ")
      : null;

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    await conn.query(
      `
        UPDATE sites
        SET status = ?, incomplete_reason = ?
        WHERE id = ?
      `,
      [status, combinedReason, siteId],
    );

    if (status === "complete") {
      await conn.query("DELETE FROM site_problems WHERE site_id = ?", [siteId]);
    } else {
      await replaceSiteProblems(conn, siteId, resolvedProblems);
    }

    await conn.commit();

    const site = await loadSiteRecord(siteId);
    revalidatePath("/sites");
    revalidatePath("/dashboard/sites");
    revalidatePath("/outstation");
    revalidatePath("/dashboard/outstation");

    return { ok: true, site };
  } catch (err) {
    await conn.rollback();
    console.error("updateSiteStatusAction error:", err);
    return { ok: false, error: "Failed to update site status." };
  } finally {
    conn.release();
  }
}
import type { RowDataPacket } from "@/lib/db";
import type { Metadata } from "next";

import { db } from "@/lib/db";

import { AddProductDrawer, type ToolCategoryOption } from "./_components/add-tools-drawer";
import type { Product, ProductStatus } from "./_components/data";
import { Products } from "./_components/tools";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Tools & Kits Inventory",
  description: "Manage office tools, outstation installation kits, and availability.",
};

interface CategoryRow extends RowDataPacket {
  id: number;
  name: string;
}

interface ToolRow extends RowDataPacket {
  id: number | string;
  name: string;
  tool_code?: string | null;
  code?: string | null;
  sku?: string | null;
  tool_sku?: string | null;
  category_name?: string | null;
  status?: string | null;
  available_qty?: number | null;
  total_qty?: number | null;
}

export default async function Page() {
  const [categoryRows] = await db.query<CategoryRow[]>("SELECT id, name FROM tool_categories ORDER BY name ASC");

  const [toolRows] = await db.query<ToolRow[]>(`
    SELECT
      t.*,
      c.name AS category_name
    FROM tools t
    LEFT JOIN tool_categories c ON t.category_id = c.id
    ORDER BY t.id DESC
  `);

  const categoryOptions: ToolCategoryOption[] = categoryRows.map((row) => ({
    id: Number(row.id),
    name: String(row.name),
  }));

  const categoryNames = categoryOptions.map((c) => c.name);

  const initialTools: Product[] = toolRows.map((row) => {
    const rawCode = row.tool_code ?? row.code ?? row.sku ?? row.tool_sku ?? null;
    const avail = Number(row.available_qty ?? 0);
    const total = Number(row.total_qty ?? avail);
    const inUse = Math.max(0, total - avail);
    return {
      id: String(row.id),
      name: String(row.name),
      sku: String(rawCode ?? `TOOL-${row.id}`),
      category: String(row.category_name ?? "Uncategorized"),
      status: (row.status as ProductStatus) || "Available",
      price: 0,
      stock: avail,
      sold: inUse,
    };
  });

  return (
    <div data-content-padding="false">
      <div className="flex h-[calc(100dvh-var(--dashboard-header-height))] min-h-0 min-w-0 flex-col gap-4 md:gap-6">
        <div className="flex shrink-0 flex-wrap items-end justify-between gap-4 px-4 pt-4 md:px-6 md:pt-6">
          <div className="flex flex-col gap-2">
            <h1 className="text-3xl leading-none font-normal tracking-tight">Tools</h1>
            <p className="text-muted-foreground text-sm">
              Manage office tools, outstation installation kits, and stock availability.
            </p>
          </div>
          <AddProductDrawer categories={categoryOptions} />
        </div>
        <Products initialTools={initialTools} categories={categoryNames} />
      </div>
    </div>
  );
}

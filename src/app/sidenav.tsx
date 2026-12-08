import type { CSSProperties, ReactNode } from "react";

import { cookies } from "next/headers";

import { cn } from "cn";
import type { RowDataPacket } from "@/lib/db";

import { AppSidebar } from "@/app/_components/sidebar/app-sidebar";
import { Separator } from "@/components/ui/separator";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AssistantWidget } from "@/features/assistant/components/assistant-widget";
import { db } from "@/lib/db";
import { getPreference } from "@/server/server-actions";

import { AccountSwitcher, type LoggedInUser } from "./_components/header/account-switcher";
import { LayoutControls } from "./_components/header/layout-controls";
import { SearchDialog } from "./_components/header/search-dialog";
import { ThemeSwitcher } from "./_components/header/theme-switcher";

interface DbHeaderUserRow extends RowDataPacket {
  id: number | string;
  name: string;
  email: string;
  role?: string | null;
  team_name?: string | null;
}

async function getCurrentHeaderUser(sessionUserId?: string, sessionUserEmail?: string): Promise<LoggedInUser | null> {
  try {
    if (!sessionUserId && !sessionUserEmail) {
      return null;
    }

    const whereClause = sessionUserId ? "WHERE u.id = ? LIMIT 1" : "WHERE LOWER(u.email) = LOWER(?) LIMIT 1";
    const paramValue = sessionUserId ? Number(sessionUserId) : sessionUserEmail!.trim().toLowerCase();

    if (sessionUserId && !Number.isFinite(paramValue)) {
      return null;
    }

    const [authRows] = await db.query<DbHeaderUserRow[]>(
      `
        SELECT u.id, u.name, u.email, u.role, t.name AS team_name
        FROM users u
        LEFT JOIN teams t ON t.id = u.team_id
        ${whereClause}
      `,
      [paramValue],
    );

    const row = authRows[0];
    if (!row) {
      return null;
    }

    return {
      id: String(row.id),
      name: String(row.name),
      email: String(row.email),
      avatar: "",
      role: String(row.role ?? "technician"),
      teamName: row.team_name ? String(row.team_name) : null,
    };
  } catch {
    return null;
  }
}

export default async function Layout({ children }: Readonly<{ children: ReactNode }>) {
  const cookieStore = await cookies();
  const defaultOpen = cookieStore.get("sidebar_state")?.value !== "false";
  const sessionUserId = cookieStore.get("session_user_id")?.value;
  const sessionUserEmail = cookieStore.get("session_user_email")?.value;

  const [[variant, collapsible], currentUser] = await Promise.all([
    Promise.all([getPreference("sidebar_variant"), getPreference("sidebar_collapsible")]),
    getCurrentHeaderUser(sessionUserId, sessionUserEmail),
  ]);

  return (
    <SidebarProvider
      defaultOpen={defaultOpen}
      style={
        {
          "--sidebar-width": "calc(var(--spacing) * 68)",
        } as CSSProperties
      }
    >
      <AppSidebar variant={variant} collapsible={collapsible} />
      <SidebarInset
        className={cn(
          "[html[data-content-layout=centered]_&>*]:mx-auto",
          "[html[data-content-layout=centered]_&>*]:w-full",
          "[html[data-content-layout=centered]_&>*]:max-w-screen-2xl",
          "peer-data-[variant=inset]:border",
          "[--dashboard-header-height:--spacing(12)]",
          "min-w-0 overflow-x-clip",
        )}
      >
        <header
          className={cn(
            "flex h-12 shrink-0 items-center gap-2 border-b transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-12",
            "[html[data-navbar-style=sticky]_&]:bg-background/50 [html[data-navbar-style=sticky]_&]:sticky [html[data-navbar-style=sticky]_&]:top-0 [html[data-navbar-style=sticky]_&]:z-50 [html[data-navbar-style=sticky]_&]:overflow-hidden [html[data-navbar-style=sticky]_&]:rounded-t-[inherit] [html[data-navbar-style=sticky]_&]:backdrop-blur-md",
          )}
        >
          <div className="flex w-full items-center justify-between px-4 lg:px-6">
            <div className="flex items-center gap-1 lg:gap-2">
              <SidebarTrigger className="-ml-1" />
              <Separator
                orientation="vertical"
                className="mx-2 data-[orientation=vertical]:h-4 data-[orientation=vertical]:self-center"
              />
              <SearchDialog />
            </div>
            <div className="flex items-center gap-2">
              <LayoutControls />
              <ThemeSwitcher />
              <AccountSwitcher currentUser={currentUser} />
            </div>
          </div>
        </header>
        <div className="min-h-0 min-w-0 flex-1 overflow-x-hidden p-4 pb-24 has-data-[content-padding=false]:p-0 md:p-6 md:pb-24 md:has-data-[content-padding=false]:p-0">
          {children}
        </div>
      </SidebarInset>
      {currentUser ? <AssistantWidget /> : null}
    </SidebarProvider>
  );
}
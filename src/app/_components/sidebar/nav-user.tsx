"use client";

import { useRouter } from "next/navigation";
import { CircleUser, EllipsisVertical, LogIn, LogOut, MapPin, Truck, Users, Wrench } from "lucide-react";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar";
import { endSessionProof } from "@/lib/session-actions";
import { getInitials } from "@/lib/utils";

export interface NavUserProfile {
  readonly id?: string;
  readonly name: string;
  readonly email: string;
  readonly avatar?: string | null;
  readonly role?: string;
  readonly teamName?: string | null;
}

function formatRoleLabel(role?: string, teamName?: string | null): string {
  const cleanRole = role ? role.replaceAll("_", " ") : "";
  if (cleanRole && teamName) return `${cleanRole} · ${teamName}`;
  if (cleanRole) return cleanRole;
  if (teamName) return teamName;
  return "";
}

export function NavUser({
  user,
  isAuthenticated = true,
  loginUrl = "/",
}: {
  readonly user: NavUserProfile;
  readonly isAuthenticated?: boolean;
  readonly loginUrl?: string;
}) {
  const router = useRouter();
  const { isMobile } = useSidebar();

  const avatarSrc = user.avatar ? user.avatar : undefined;
  const metaText = formatRoleLabel(user.role, user.teamName);

  async function handleLogout() {
    document.cookie = "session_user_id=; path=/; max-age=0; samesite=lax";
    document.cookie = "session_user_email=; path=/; max-age=0; samesite=lax";
    // Best effort: signing out must work even if the server cannot be reached.
    await endSessionProof().catch(() => {});
    router.push(loginUrl);
    router.refresh();
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
            >
              <Avatar className="h-8 w-8 rounded-lg">
                <AvatarImage src={avatarSrc} alt={user.name} />
                <AvatarFallback className="rounded-lg">{getInitials(user.name)}</AvatarFallback>
              </Avatar>
              <div className="grid min-w-0 flex-1 text-left text-sm leading-tight">
                <span className="truncate font-medium">{user.name}</span>
                <span className="text-muted-foreground truncate text-xs">{metaText || user.email}</span>
              </div>
              <EllipsisVertical className="ml-auto size-4" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-(--radix-dropdown-menu-trigger-width) min-w-56 rounded-lg"
            side={isMobile ? "bottom" : "right"}
            align="end"
            sideOffset={4}
          >
            <DropdownMenuLabel className="p-0 font-normal">
              <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
                <Avatar className="h-8 w-8 rounded-lg">
                  <AvatarImage src={avatarSrc} alt={user.name} />
                  <AvatarFallback className="rounded-lg">{getInitials(user.name)}</AvatarFallback>
                </Avatar>
                <div className="grid min-w-0 flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-semibold">{user.name}</span>
                  <span className="text-muted-foreground truncate text-xs">{user.email}</span>
                  {metaText && (
                    <span className="text-muted-foreground truncate text-xs capitalize">{metaText}</span>
                  )}
                </div>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem onClick={() => router.push("/tools")}>
                <Wrench className="mr-2 size-4" />
                Tools Inventory
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => router.push("/outstation")}>
                <Truck className="mr-2 size-4" />
                Outstation Dispatch
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => router.push("/sites")}>
                <MapPin className="mr-2 size-4" />
                Sites
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => router.push("/users")}>
                <Users className="mr-2 size-4" />
                Users &amp; Teams
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            {isAuthenticated ? (
              <DropdownMenuItem onClick={handleLogout} className="text-destructive focus:text-destructive">
                <LogOut className="mr-2 size-4" />
                Log out
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem onClick={() => router.push(loginUrl)}>
                <LogIn className="mr-2 size-4" />
                Sign in
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
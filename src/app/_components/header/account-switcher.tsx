"use client";

import { useRouter } from "next/navigation";

import { LogIn, LogOut, MapPin, Truck, Users, Wrench } from "lucide-react";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { endSessionProof } from "@/lib/session-actions";
import { getInitials } from "@/lib/utils";

export interface LoggedInUser {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly avatar?: string;
  readonly role: string;
  readonly teamName?: string | null;
}

function formatRoleText(role: string): string {
  return role.replaceAll("_", " ");
}

export function AccountSwitcher({
  currentUser,
  loginUrl = "/",
}: {
  readonly currentUser: LoggedInUser | null;
  readonly loginUrl?: string;
}) {
  const router = useRouter();

  async function handleLogout() {
    document.cookie = "session_user_id=; path=/; max-age=0; samesite=lax";
    document.cookie = "session_user_email=; path=/; max-age=0; samesite=lax";
    // Best effort: signing out must work even if the server cannot be reached.
    await endSessionProof().catch(() => {});
    router.push(loginUrl);
    router.refresh();
  }

  if (!currentUser) {
    return (
      <Button size="sm" variant="outline" onClick={() => router.push(loginUrl)}>
        <LogIn className="mr-1.5 size-4" />
        Sign in
      </Button>
    );
  }

  const avatarSrc = currentUser.avatar ? currentUser.avatar : undefined;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Logged in as ${currentUser.name}`}
          className="focus-visible:ring-ring flex items-center gap-2 rounded-lg outline-none focus-visible:ring-2"
        >
          <Avatar className="size-8 rounded-lg">
            <AvatarImage src={avatarSrc} alt={currentUser.name} />
            <AvatarFallback>{getInitials(currentUser.name)}</AvatarFallback>
          </Avatar>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="min-w-60 space-y-1 rounded-lg" side="bottom" align="end" sideOffset={4}>
        <DropdownMenuLabel className="font-normal">
          <div className="flex items-center gap-2 py-1">
            <Avatar className="size-8 rounded-lg">
              <AvatarImage src={avatarSrc} alt={currentUser.name} />
              <AvatarFallback>{getInitials(currentUser.name)}</AvatarFallback>
            </Avatar>
            <div className="grid min-w-0 flex-1 text-left text-sm leading-tight">
              <span className="truncate font-semibold">{currentUser.name}</span>
              <span className="text-muted-foreground truncate text-xs">{currentUser.email}</span>
              <span className="text-muted-foreground truncate text-xs capitalize">
                {formatRoleText(currentUser.role)}
                {currentUser.teamName ? ` · ${currentUser.teamName}` : ""}
              </span>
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
            Users & Teams
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={handleLogout}>
          <LogOut className="mr-2 size-4" />
          Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

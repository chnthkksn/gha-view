"use client";

import { useQueryClient } from "@tanstack/react-query";
import { clearDashboardData } from "@/hooks/use-dashboard-cache";
import { useSession, signOut } from "@/lib/auth-client";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { CompactRateLimit } from "@/components/dashboard/compact-rate-limit";
import { Github, LogOut, RefreshCw, User, Shield } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { AutoRefreshToggle } from "@/components/dashboard/auto-refresh-toggle";
import { CommandMenuButton } from "@/components/dashboard/command-menu";
import { ThemeToggle } from "@/components/theme-toggle";
import { useDashboard } from "@/contexts/dashboard-context";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/dashboard/profile", label: "Profile" },
  { href: "/dashboard/security", label: "Security" },
];

export function DashboardHeader() {
  const { data: session, isPending } = useSession();
  const router = useRouter();
  const queryClient = useQueryClient();
  const pathname = usePathname();
  const {
    onRefresh,
    isRefreshing,
    isAutoRefreshEnabled,
    onAutoRefreshToggle,
  } = useDashboard();

  const isDashboardHome = pathname === "/dashboard";

  const handleSignOut = async () => {
    await signOut();
    await clearDashboardData(queryClient);
    router.push("/");
  };

  if (!session?.user && !isPending) return null;

  return (
    <header className="hidden md:block sticky top-0 z-50 w-full bg-background/90 backdrop-blur border-b border-border">
      <div className="px-6 flex h-14 items-center gap-6 max-w-[1400px] mx-auto">
        <div className="flex items-center gap-2.5 min-w-0 shrink-0">
          <div className="w-[26px] h-[26px] rounded-md bg-primary flex items-center justify-center shrink-0">
            <span className="text-primary-foreground font-extrabold text-sm">
              gh
            </span>
          </div>
          <span className="font-bold text-base tracking-tight">
            gha-view
          </span>
        </div>

        <nav className="flex items-center gap-1">
          {NAV_ITEMS.map((item) => {
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "px-2.5 py-1.5 rounded-md text-sm transition-colors",
                  isActive
                    ? "bg-foreground/[0.06] text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-4 ml-auto">
          <CommandMenuButton />
          {isDashboardHome && (
            <>
              {onAutoRefreshToggle && (
                <AutoRefreshToggle
                  isEnabled={!!isAutoRefreshEnabled}
                  onToggle={onAutoRefreshToggle}
                />
              )}
              <div className="hidden lg:block">
                <CompactRateLimit />
              </div>
              {onRefresh && (
                <button
                  onClick={onRefresh}
                  disabled={isRefreshing}
                  title="Refresh"
                  className="flex items-center justify-center h-[30px] w-[30px] rounded-md border border-foreground/10 text-foreground cursor-pointer disabled:opacity-50 hover:bg-foreground/[0.04] transition-colors"
                >
                  <RefreshCw
                    className={cn("h-3.5 w-3.5", isRefreshing && "animate-spin")}
                  />
                  <span className="sr-only">Refresh</span>
                </button>
              )}
              <a
                href="https://github.com/chnthkksn/gha-view"
                target="_blank"
                rel="noopener noreferrer"
                className="hidden xl:flex items-center gap-1.5 text-muted-foreground hover:text-foreground transition-colors text-[13px]"
              >
                ★ Star
              </a>
            </>
          )}
          <ThemeToggle className="-mx-2" />
          {session?.user ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                aria-label="Account menu"
                className="relative h-7 w-7 rounded-full cursor-pointer">
                <Avatar className="h-7 w-7 border border-foreground/10">
                  <AvatarImage
                    src={session.user.image || undefined}
                    alt={session.user.name || ""}
                  />
                  <AvatarFallback className="bg-secondary text-muted-foreground text-[13px] font-semibold">
                    {session.user.name?.[0]?.toUpperCase() || "U"}
                  </AvatarFallback>
                </Avatar>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-56" align="end" forceMount>
              <DropdownMenuLabel className="font-normal">
                <div className="flex flex-col space-y-1">
                  <p className="text-[15px] font-medium leading-none">
                    {session.user.name}
                  </p>
                  <p className="text-[13px] leading-none text-muted-foreground">
                    {session.user.email}
                  </p>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => router.push("/dashboard/profile")}
                className="cursor-pointer"
              >
                <User className="mr-2 h-4 w-4" />
                <span>Profile</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => router.push("/dashboard/security")}
                className="cursor-pointer"
              >
                <Shield className="mr-2 h-4 w-4" />
                <span>Security</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => {
                  const clientId = process.env.NEXT_PUBLIC_GITHUB_CLIENT_ID;
                  window.open(
                    `https://github.com/settings/connections/applications/${clientId}`,
                    "_blank"
                  );
                }}
                className="cursor-pointer"
              >
                <Github className="mr-2 h-4 w-4" />
                <span>Manage Access</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={handleSignOut}
                variant="destructive"
                className="cursor-pointer"
              >
                <LogOut className="mr-2 h-4 w-4" />
                <span>Log out</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          ) : (
            <div className="h-7 w-7 rounded-full bg-muted" />
          )}
        </div>
      </div>
    </header>
  );
}

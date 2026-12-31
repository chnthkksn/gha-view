"use client";

import { Activity, FolderGit2, Menu, Search } from "lucide-react";
import { useRouter, usePathname } from "next/navigation";
import { useState } from "react";
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { useQueryClient } from "@tanstack/react-query";
import { clearDashboardData } from "@/hooks/use-dashboard-cache";
import { useSession, signOut } from "@/lib/auth-client";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { User, Shield, LogOut, RefreshCw, Github } from "lucide-react";
import { AutoRefreshToggle } from "@/components/dashboard/auto-refresh-toggle";
import { CompactRateLimit } from "@/components/dashboard/compact-rate-limit";
import {
  useDashboard,
  useDashboardView,
  type MobileView,
} from "@/contexts/dashboard-context";
import { openCommandMenu } from "@/components/dashboard/command-menu";
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/utils";

const NAV_VIEWS = [
  { view: "runs", label: "Runs", Icon: Activity },
  { view: "repos", label: "Repos", Icon: FolderGit2 },
] as const;

export function MobileNav() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const pathname = usePathname();
  const { data: session } = useSession();
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  // Get dashboard-specific features from context when on dashboard page
  const { onRefresh, isRefreshing, isAutoRefreshEnabled, onAutoRefreshToggle } =
    useDashboard();

  const { mobileView, setMobileView } = useDashboardView();
  const onDashboard = pathname === "/dashboard";

  const showView = (view: MobileView) => {
    setMobileView(view);
    if (!onDashboard) router.push("/dashboard");
    window.scrollTo({ top: 0 });
  };

  const handleSignOut = async () => {
    await signOut();
    await clearDashboardData(queryClient);
    router.push("/");
  };

  return (
    <>
      {/* Bottom Navigation Bar */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-background border-t pb-[env(safe-area-inset-bottom)]">
        <div className="grid grid-cols-4 h-14">
          {NAV_VIEWS.map(({ view, label, Icon }) => {
            const isActive = onDashboard && mobileView === view;
            return (
              <button
                key={view}
                onClick={() => showView(view)}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex flex-col items-center justify-center gap-1 text-[13px]",
                  isActive ? "text-foreground" : "text-muted-foreground"
                )}
              >
                <Icon className="h-5 w-5" />
                {label}
              </button>
            );
          })}
          <button
            onClick={openCommandMenu}
            className="flex flex-col items-center justify-center gap-1 text-[13px] text-muted-foreground"
          >
            <Search className="h-5 w-5" />
            Search
          </button>
          <button
            onClick={() => setIsDrawerOpen(true)}
            className="flex flex-col items-center justify-center gap-1 text-[13px] text-muted-foreground"
          >
            <Menu className="h-5 w-5" />
            Menu
          </button>
        </div>
      </nav>

      {/* Menu Drawer */}
      <Drawer open={isDrawerOpen} onOpenChange={setIsDrawerOpen}>
        <DrawerContent>
          <DrawerHeader>
            <DrawerTitle>Menu</DrawerTitle>
          </DrawerHeader>
          <div className="p-4 space-y-4 pb-8">
            {/* User Profile */}
            {session?.user && (
              <div className="flex items-center gap-3 p-3 rounded-lg border bg-card">
                <Avatar className="h-10 w-10">
                  <AvatarImage src={session.user.image || undefined} />
                  <AvatarFallback>
                    {session.user.name?.[0] || "U"}
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1 min-w-0">
                  <div className="font-medium truncate">
                    {session.user.name}
                  </div>
                  <div className="text-[13px] text-muted-foreground truncate">
                    {session.user.email}
                  </div>
                </div>
              </div>
            )}

            {/* Quick Actions */}
            <div className="space-y-2">
              <Button
                variant="outline"
                className="w-full justify-start"
                onClick={() => {
                  router.push("/dashboard/profile");
                  setIsDrawerOpen(false);
                }}
              >
                <User className="h-4 w-4 mr-2" />
                Profile
              </Button>

              <Button
                variant="outline"
                className="w-full justify-start"
                onClick={() => {
                  router.push("/dashboard/security");
                  setIsDrawerOpen(false);
                }}
              >
                <Shield className="h-4 w-4 mr-2" />
                Security
              </Button>

              <Button
                variant="outline"
                className="w-full justify-start"
                asChild
              >
                <a
                  href={`https://github.com/settings/connections/applications/${process.env.NEXT_PUBLIC_GITHUB_CLIENT_ID}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Github className="h-4 w-4 mr-2" />
                  Manage Access
                </a>
              </Button>
            </div>

            {/* Settings */}
            <div className="space-y-3 pt-4 border-t">
              {onRefresh && (
                <div className="flex items-center justify-between">
                  <span className="text-[15px] font-medium">Refresh Data</span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      onRefresh();
                      setIsDrawerOpen(false);
                    }}
                    disabled={isRefreshing}
                  >
                    <RefreshCw
                      className={`h-4 w-4 ${
                        isRefreshing ? "animate-spin" : ""
                      }`}
                    />
                  </Button>
                </div>
              )}

              <div className="flex items-center justify-between">
                <span className="text-[15px] font-medium">Light or dark mode</span>
                <ThemeToggle className="border border-input" />
              </div>

              {onAutoRefreshToggle && (
                <AutoRefreshToggle
                  isEnabled={isAutoRefreshEnabled || false}
                  onToggle={onAutoRefreshToggle}
                />
              )}

              <CompactRateLimit />
            </div>

            {/* Sign Out */}
            <Button
              variant="destructive"
              className="w-full"
              onClick={handleSignOut}
            >
              <LogOut className="h-4 w-4 mr-2" />
              Sign Out
            </Button>
          </div>
        </DrawerContent>
      </Drawer>
    </>
  );
}

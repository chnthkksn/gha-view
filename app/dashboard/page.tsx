"use client";

import { useSession } from "@/lib/auth-client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useMemo } from "react";
import PullToRefresh from "react-simple-pull-to-refresh";
import { StatsOverview } from "@/components/dashboard/stats-overview";
import { RepoList } from "@/components/dashboard/repo-list";
import type { GitHubRepository, GitHubWorkflowRun } from "@/types/github";
import { WorkflowRuns } from "@/components/dashboard/workflow-runs";
import { RateLimitIndicator } from "@/components/dashboard/rate-limit-indicator";
import { MobileStatusBar } from "@/components/dashboard/mobile-status-bar";
import {
  REPO_REFRESH_INTERVAL,
  useRecentRuns,
  useRepositories,
} from "@/hooks/use-github-data";
import {
  calculateRepoRunStats,
  calculateWorkflowStats,
} from "@/lib/utils/github-helpers";
import { Github, RefreshCw } from "lucide-react";
import { useSetDashboard } from "@/contexts/dashboard-context";

export default function DashboardPage() {
  const { data: session, isPending } = useSession();
  const router = useRouter();
  const [isAutoRefreshEnabled, setIsAutoRefreshEnabled] = useState(false);
  const [selectedRepo, setSelectedRepo] = useState<string | null>(null);
  const setDashboard = useSetDashboard();

  const {
    data: repoList = [],
    isLoading: reposLoading,
    refetch: refetchRepos,
    isRefetching: reposRefetching,
  } = useRepositories({
    enabled: !!session?.user,
    // Repo discovery is expensive: refresh it rarely, poll runs instead
    refetchInterval: isAutoRefreshEnabled ? REPO_REFRESH_INTERVAL : false,
  });

  const repoNames = useMemo(
    () => repoList.map((repo) => repo.full_name),
    [repoList]
  );

  const {
    data: runsByRepo,
    isLoading: runsLoading,
    refetch: refetchRuns,
    isRefetching: runsRefetching,
    dataUpdatedAt: runsUpdatedAt,
  } = useRecentRuns(repoNames, {
    enabled: !!session?.user,
    autoRefresh: isAutoRefreshEnabled,
  });

  // Attach runs and per-repo stats to each repo
  const repositories = useMemo<GitHubRepository[]>(
    () =>
      repoList.map((repo) => {
        const entry = runsByRepo?.[repo.full_name];
        return entry
          ? {
              ...repo,
              recent_runs: entry.runs,
              stats: calculateRepoRunStats(entry.runs),
            }
          : repo;
      }),
    [repoList, runsByRepo]
  );

  // All recent runs, newest first, for the "Latest Runs" section
  const workflowRuns = useMemo(
    () =>
      repositories
        .flatMap((repo) => repo.recent_runs || [])
        .sort(
          (a, b) =>
            new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        ),
    [repositories]
  );

  const stats = calculateWorkflowStats(workflowRuns, repositories.length);
  const isRefreshing = reposRefetching || runsRefetching;
  const lastUpdated = runsUpdatedAt || 0;

  const visibleRuns = selectedRepo
    ? workflowRuns.filter(
        (run: GitHubWorkflowRun) => run.repository.full_name === selectedRepo
      )
    : workflowRuns;

  const handleRepoClick = (fullName: string) => {
    setSelectedRepo((current) => (current === fullName ? null : fullName));
  };

  // Manual refresh: re-check runs (cheap with ETags) and re-discover repos
  const handleRefresh = useCallback(async () => {
    await Promise.all([refetchRepos(), refetchRuns()]);
  }, [refetchRepos, refetchRuns]);

  // Update dashboard context with current state
  useEffect(() => {
    setDashboard({
      onRefresh: () => {
        handleRefresh();
      },
      isRefreshing,
      isAutoRefreshEnabled,
      onAutoRefreshToggle: setIsAutoRefreshEnabled,
      lastUpdated,
    });
  }, [
    isRefreshing,
    isAutoRefreshEnabled,
    handleRefresh,
    setDashboard,
    lastUpdated,
  ]);

  useEffect(() => {
    if (!isPending && !session?.user) {
      router.push("/");
    }
  }, [session, isPending, router]);

  // Handle scroll-to query parameter
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const scrollTo = params.get("scrollTo");

    if (scrollTo === "workflows") {
      // Small delay to ensure content is rendered
      const timer = setTimeout(() => {
        const element = document.getElementById("workflow-runs-mobile");
        if (element) {
          element.scrollIntoView({ behavior: "smooth", block: "start" });
          // Clean up URL without reloading
          window.history.replaceState({}, "", "/dashboard");
        }
      }, 100);

      return () => clearTimeout(timer);
    }
  }, []);

  if (isPending || !session?.user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="animate-pulse text-xl">Loading...</div>
      </div>
    );
  }

  const pullingContent = (
    <div className="flex flex-col items-center justify-center py-4">
      <RefreshCw className="h-6 w-6 text-muted-foreground animate-spin" />
      <span className="text-sm text-muted-foreground mt-2">
        Pull to refresh
      </span>
    </div>
  );

  const refreshingContent = (
    <div className="flex flex-col items-center justify-center py-4">
      <RefreshCw className="h-6 w-6 text-primary animate-spin" />
      <span className="text-sm text-primary mt-2">Refreshing...</span>
    </div>
  );

  return (
    <div className="min-h-screen bg-background">
      {/* Mobile Status Bar */}
      <MobileStatusBar lastUpdated={lastUpdated} isRefreshing={isRefreshing} />

      {/* Main content wrapped with PullToRefresh for mobile */}
      <PullToRefresh
        onRefresh={handleRefresh}
        pullingContent={pullingContent}
        refreshingContent={refreshingContent}
        pullDownThreshold={80}
        maxPullDownDistance={120}
        resistance={2.5}
        className="min-h-[calc(100vh-64px)]"
      >
        <main className="px-3 sm:px-4 md:px-6 py-4 sm:py-6 md:py-8 pb-20 md:pb-8 space-y-4 sm:space-y-6 md:space-y-8 max-w-[2000px] mx-auto">
          {/* Rate Limit Warning */}
          <RateLimitIndicator />
          {/* Stats Overview */}
          <StatsOverview
            stats={stats}
            isLoading={reposLoading || runsLoading}
          />
          {/* Grid layout for repos and workflows */}
          <div
            className="grid gap-4 sm:gap-6 lg:grid-cols-[300px_1fr] lg:h-[600px]"
            data-workflow-section
          >
            <RepoList
              repositories={repositories}
              isLoading={reposLoading}
              selectedRepo={selectedRepo}
              onRepoClick={handleRepoClick}
            />
            {/* Desktop version - hidden on mobile */}
            <WorkflowRuns
              runs={visibleRuns}
              isLoading={reposLoading || runsLoading}
            />
          </div>
          {/* Footer */}
          <div className="mt-6 sm:mt-8 text-center pb-6 sm:pb-8 border-t pt-6 sm:pt-8 border-border/40">
            <a
              href="https://github.com/chnthkksn/gha-view"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              <Github className="h-4 w-4" />
              <span>Star on GitHub</span>
            </a>
          </div>
        </main>
      </PullToRefresh>
    </div>
  );
}

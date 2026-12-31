"use client";

import { useSession } from "@/lib/auth-client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useMemo } from "react";
import PullToRefresh from "react-simple-pull-to-refresh";
import { StatsOverview } from "@/components/dashboard/stats-overview";
import { RepoList } from "@/components/dashboard/repo-list";
import type { GitHubRepository } from "@/types/github";
import { WorkflowRuns } from "@/components/dashboard/workflow-runs";
import { RateLimitIndicator } from "@/components/dashboard/rate-limit-indicator";
import { ActiveRuns } from "@/components/dashboard/active-runs";
import { SyncStatus, type SyncPhase } from "@/components/dashboard/sync-status";
import {
  REPO_REFRESH_INTERVAL,
  useRecentRuns,
  useRepositories,
} from "@/hooks/use-github-data";
import {
  summarizeRuns,
  calculateWorkflowStats,
  typicalDurations,
} from "@/lib/utils/github-helpers";
import { RefreshCw } from "lucide-react";
import { useMobileView, useSetDashboard } from "@/contexts/dashboard-context";
import { cn } from "@/lib/utils";

const NO_REPOS: GitHubRepository[] = [];

export default function DashboardPage() {
  const { data: session, isPending } = useSession();
  const router = useRouter();
  const [isAutoRefreshEnabled, setIsAutoRefreshEnabled] = useState(true);
  const [selectedRepo, setSelectedRepo] = useState<string | null>(null);
  const [mobileView, setMobileView] = useMobileView();
  const setDashboard = useSetDashboard();

  const {
    data: repoList = NO_REPOS,
    isPending: reposPending,
    isError: reposFailed,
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
    isFetching: runsFetching,
    isError: runsFailed,
    progress,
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
              stats: summarizeRuns(entry.runs),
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

  const typical = useMemo(() => typicalDurations(workflowRuns), [workflowRuns]);
  const stats = useMemo(
    () => calculateWorkflowStats(workflowRuns, repositories.length),
    [workflowRuns, repositories.length]
  );

  // Repos without an entry: still loading, or GitHub returned an error
  const missingRepos = runsByRepo
    ? repoList.filter((repo) => !runsByRepo[repo.full_name]).length
    : repoList.length;
  const runsLoading = missingRepos > 0 && runsFetching;
  const isFirstLoad = (reposPending && !reposFailed) || runsLoading;
  const isRefreshing = reposRefetching || runsRefetching;
  const lastUpdated = runsUpdatedAt || 0;

  let phase: SyncPhase = "idle";
  if (isPending) phase = "session";
  else if (reposPending && !reposFailed) phase = "repos";
  else if (runsLoading) phase = "runs";
  else if (isRefreshing) phase = "refreshing";

  const { activeRuns, finishedRuns } = useMemo(() => {
    const visible = selectedRepo
      ? workflowRuns.filter((r) => r.repository.full_name === selectedRepo)
      : workflowRuns;
    return {
      // Running first, then queued or waiting
      activeRuns: visible
        .filter((r) => r.status !== "completed")
        .sort(
          (a, b) =>
            Number(b.status === "in_progress") -
            Number(a.status === "in_progress")
        ),
      finishedRuns: visible.filter((r) => r.status === "completed"),
    };
  }, [workflowRuns, selectedRepo]);

  const handleRepoClick = (fullName: string) => {
    setSelectedRepo((current) => (current === fullName ? null : fullName));
    // Phones show one list at a time: go to the runs this just filtered
    setMobileView("runs");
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

  if (!isPending && !session?.user) return null;

  const hideOnMobile = (view: "runs" | "repos") =>
    mobileView === view ? undefined : "max-md:hidden";

  const pullingContent = (
    <div className="flex flex-col items-center justify-center py-4">
      <RefreshCw className="h-6 w-6 text-muted-foreground animate-spin" />
      <span className="text-[15px] text-muted-foreground mt-2">
        Pull to refresh
      </span>
    </div>
  );

  const refreshingContent = (
    <div className="flex flex-col items-center justify-center py-4">
      <RefreshCw className="h-6 w-6 text-primary animate-spin" />
      <span className="text-[15px] text-primary mt-2">Refreshing...</span>
    </div>
  );

  return (
    <div className="min-h-screen bg-background">
      {/* Main content wrapped with PullToRefresh for mobile */}
      <PullToRefresh
        onRefresh={handleRefresh}
        pullingContent={pullingContent}
        refreshingContent={refreshingContent}
        pullDownThreshold={80}
        maxPullDownDistance={120}
        resistance={2.5}
        // The library hides overflow, which would break the sticky sidebar
        className="overflow-clip! [&_.ptr\\_\\_children]:overflow-clip!"
      >
        <main className="mx-auto max-w-[1400px] space-y-8 px-4 pt-2 pb-24 md:px-6 md:pt-4 md:pb-12">
          <SyncStatus
            phase={phase}
            progress={progress}
            lastUpdated={lastUpdated}
            onRefresh={handleRefresh}
          />
          <RateLimitIndicator />

          {reposFailed && repoList.length === 0 ? (
            <LoadError
              message="Couldn't load your repositories from GitHub."
              onRetry={handleRefresh}
            />
          ) : (
            <>
              {!runsFetching && (runsFailed || missingRepos > 0) && (
                <LoadError
                  message={
                    missingRepos > 0
                      ? `Couldn't load runs for ${missingRepos} of ${repoList.length} repositories.`
                      : "Couldn't check for new runs. Showing the last ones loaded."
                  }
                  onRetry={handleRefresh}
                />
              )}
              <div className={cn("space-y-8", hideOnMobile("runs"))}>
                <StatsOverview stats={stats} isLoading={isFirstLoad} />
                <ActiveRuns
                  runs={activeRuns}
                  typical={typical}
                  isLoading={isFirstLoad}
                />
              </div>
              <div className="grid items-start gap-8 md:grid-cols-[240px_minmax(0,1fr)] lg:grid-cols-[280px_minmax(0,1fr)]">
                <RepoList
                  repositories={repositories}
                  isLoading={reposPending}
                  selectedRepo={selectedRepo}
                  onRepoClick={handleRepoClick}
                  className={hideOnMobile("repos")}
                />
                <div className={cn("min-w-0", hideOnMobile("runs"))}>
                  <WorkflowRuns
                    runs={finishedRuns}
                    isLoading={isFirstLoad}
                    selectedRepo={repositories.find(
                      (repo) => repo.full_name === selectedRepo
                    )}
                    onClearRepo={() => setSelectedRepo(null)}
                  />
                </div>
              </div>
            </>
          )}
        </main>
      </PullToRefresh>
    </div>
  );
}

function LoadError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 px-4 py-3 text-[15px]"
    >
      {message}
      <button
        onClick={onRetry}
        className="cursor-pointer font-medium underline underline-offset-4"
      >
        Try again
      </button>
    </div>
  );
}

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
import { FailingWorkflows } from "@/components/dashboard/failing-workflows";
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
  failingWorkflows,
  formatTime,
  typicalDurations,
} from "@/lib/utils/github-helpers";
import { RefreshCw } from "lucide-react";
import { useDashboardView, useSetDashboard } from "@/contexts/dashboard-context";
import { cn } from "@/lib/utils";

const NO_REPOS: GitHubRepository[] = [];

export default function DashboardPage() {
  const { data: session, isPending } = useSession();
  const router = useRouter();
  const [isAutoRefreshEnabled, setIsAutoRefreshEnabled] = useState(true);
  const {
    mobileView,
    setMobileView,
    selectedRepo: selectedName,
    setSelectedRepo,
    runSearch,
    setRunSearch,
    canFetch,
  } = useDashboardView();
  const setDashboard = useSetDashboard();

  const {
    data: repoList = NO_REPOS,
    isPending: reposPending,
    isError: reposFailed,
    refetch: refetchRepos,
    isRefetching: reposRefetching,
  } = useRepositories({
    enabled: canFetch,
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
    pausedUntil,
    refetch: refetchRuns,
    isRefetching: runsRefetching,
    dataUpdatedAt: runsUpdatedAt,
  } = useRecentRuns(repoNames, {
    enabled: canFetch,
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

  // Everything below the repo list covers the selected repo, or all of them
  const selectedRepo = repositories.find(
    (repo) => repo.full_name === selectedName
  );
  const visibleRepos = useMemo(
    () => (selectedRepo ? [selectedRepo] : repositories),
    [selectedRepo, repositories]
  );

  // Their recent runs, newest first
  const workflowRuns = useMemo(
    () =>
      visibleRepos
        .flatMap((repo) => repo.recent_runs || [])
        .sort(
          (a, b) =>
            new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        ),
    [visibleRepos]
  );

  const typical = useMemo(() => typicalDurations(workflowRuns), [workflowRuns]);
  const stats = useMemo(
    () => calculateWorkflowStats(visibleRepos),
    [visibleRepos]
  );
  const failing = useMemo(() => failingWorkflows(visibleRepos), [visibleRepos]);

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
    return {
      // Running first, then queued or waiting
      activeRuns: workflowRuns
        .filter((r) => r.status !== "completed")
        .sort(
          (a, b) =>
            Number(b.status === "in_progress") -
            Number(a.status === "in_progress")
        ),
      finishedRuns: workflowRuns.filter((r) => r.status === "completed"),
    };
  }, [workflowRuns]);

  const handleRepoClick = (fullName: string) => {
    setSelectedRepo(selectedName === fullName ? null : fullName);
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
        <main className="space-y-4 px-4 pt-2 pb-24 md:px-6 md:pb-6">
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
              {!runsFetching && (runsFailed || missingRepos > 0 || pausedUntil > 0) && (
                <LoadError
                  message={
                    pausedUntil > 0
                      ? `GitHub asked us to slow down. You can expect new runs after ${formatTime(pausedUntil)}.`
                      : missingRepos > 0
                      ? `Couldn't load runs for ${missingRepos} of ${repoList.length} repositories.`
                      : "Couldn't check for new runs. Showing the last ones loaded."
                  }
                  onRetry={handleRefresh}
                />
              )}
              <div className={hideOnMobile("runs")}>
                <StatsOverview
                  stats={stats}
                  repoCount={repositories.length}
                  isLoading={isFirstLoad}
                  selectedRepo={selectedRepo}
                  onClearRepo={() => setSelectedRepo(null)}
                />
              </div>
              <div className="grid items-start gap-4 md:grid-cols-[260px_minmax(0,1fr)] lg:grid-cols-[320px_minmax(0,1fr)] wide:grid-cols-[340px_minmax(0,1fr)_420px]">
                {/* Above the lists, or a third column on very wide screens */}
                <div
                  className={cn(
                    "min-w-0 space-y-4 md:col-span-2 wide:sticky wide:top-18 wide:order-last wide:col-span-1 wide:max-h-[calc(100dvh-5.5rem)] wide:overflow-y-auto [scrollbar-width:thin]",
                    hideOnMobile("runs")
                  )}
                >
                  <FailingWorkflows failing={failing} />
                  <ActiveRuns
                    runs={activeRuns}
                    typical={typical}
                    isLoading={isFirstLoad}
                  />
                </div>
                <RepoList
                  repositories={repositories}
                  isLoading={reposPending}
                  selectedRepo={selectedName}
                  onRepoClick={handleRepoClick}
                  className={hideOnMobile("repos")}
                />
                <div className={cn("min-w-0", hideOnMobile("runs"))}>
                  <WorkflowRuns
                    runs={finishedRuns}
                    isLoading={isFirstLoad}
                    selectedRepo={selectedRepo}
                    search={runSearch}
                    onSearchChange={setRunSearch}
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

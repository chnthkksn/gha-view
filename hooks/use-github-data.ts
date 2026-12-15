"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  GitHubRepository,
  GitHubWorkflowRun,
  RepoRunsResult,
} from "@/types/github";

/** Repo discovery is expensive and rarely changes. */
export const REPO_REFRESH_INTERVAL = 15 * 60 * 1000;
/** Run polling while something is queued or in progress. */
export const ACTIVE_RUNS_INTERVAL = 15 * 1000;
/** Run polling when everything is idle. */
export const IDLE_RUNS_INTERVAL = 60 * 1000;

interface UseRepositoriesOptions {
  enabled?: boolean;
  refetchInterval?: number | false;
}

export function useRepositories(options: UseRepositoriesOptions = {}) {
  const { enabled = true, refetchInterval = false } = options;

  return useQuery<GitHubRepository[]>({
    queryKey: ["repositories"],
    queryFn: async () => {
      const response = await fetch("/api/repos");
      if (!response.ok) {
        throw new Error("Failed to fetch repositories");
      }
      const result = await response.json();
      return result.repositories || [];
    },
    enabled,
    refetchInterval,
    staleTime: REPO_REFRESH_INTERVAL,
  });
}

/** Per-repo runs plus the ETag GitHub returned for them. */
export type RunsByRepo = Record<
  string,
  { etag?: string; runs: GitHubWorkflowRun[] }
>;

interface UseRecentRunsOptions {
  enabled?: boolean;
  autoRefresh?: boolean;
}

export function hasActiveRuns(data: RunsByRepo | undefined): boolean {
  if (!data) return false;
  return Object.values(data).some(({ runs }) =>
    runs.some((r) => r.status === "in_progress" || r.status === "queued")
  );
}

/**
 * Recent runs for the given repos. Each poll sends the last ETag per repo,
 * so repos with no new activity cost no rate limit (GitHub answers 304)
 * and we keep the runs we already have.
 */
export function useRecentRuns(
  repoNames: string[],
  options: UseRecentRunsOptions = {}
) {
  const { enabled = true, autoRefresh = false } = options;
  const queryClient = useQueryClient();
  const queryKey = ["recent-runs", [...repoNames].sort().join(",")];

  return useQuery<RunsByRepo>({
    queryKey,
    queryFn: async () => {
      // Reuse ETags from any earlier run query, so a changed repo list
      // (new query key) doesn't throw away cached runs for unchanged repos
      const previous: RunsByRepo = Object.assign(
        {},
        ...queryClient
          .getQueriesData<RunsByRepo>({ queryKey: ["recent-runs"] })
          .map(([, data]) => data ?? {}),
        queryClient.getQueryData<RunsByRepo>(queryKey) ?? {}
      );

      const response = await fetch("/api/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          repos: repoNames.map((full_name) => ({
            full_name,
            etag: previous[full_name]?.etag,
          })),
        }),
      });
      if (!response.ok) {
        throw new Error("Failed to fetch workflow runs");
      }
      const { results } = (await response.json()) as {
        results: Record<string, RepoRunsResult>;
      };

      const next: RunsByRepo = {};
      for (const name of repoNames) {
        const result = results[name];
        if (result?.status === "ok") {
          next[name] = { etag: result.etag, runs: result.runs };
        } else if (previous[name]) {
          // Not modified, or a transient error: keep what we have
          next[name] = previous[name];
        }
      }
      return next;
    },
    enabled: enabled && repoNames.length > 0,
    staleTime: 10 * 1000,
    refetchInterval: (query) => {
      if (!autoRefresh) return false;
      return hasActiveRuns(query.state.data)
        ? ACTIVE_RUNS_INTERVAL
        : IDLE_RUNS_INTERVAL;
    },
  });
}

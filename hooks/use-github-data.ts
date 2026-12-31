"use client";

import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  GitHubRepository,
  GitHubWorkflowRun,
  RepoRunsResult,
} from "@/types/github";
import { mapWithConcurrency } from "@/lib/utils/concurrency";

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
    queryKey: REPOS_QUERY_KEY,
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

/** Repos per request on first load: small, so rows show up early. */
const FIRST_LOAD_BATCH = 20;
/** Repos per request when refreshing what is already on screen. */
const REFRESH_BATCH = 200;
const PARALLEL_BATCHES = 2;

/** Repos checked so far in the current (or last) fetch. */
export interface RunsProgress {
  done: number;
  total: number;
}

async function fetchRunsBatch(
  repoNames: string[],
  previous: RunsByRepo
): Promise<{
  results: Record<string, RepoRunsResult>;
  /** Set when GitHub asked us to slow down: seconds to wait */
  retryAfter?: number;
}> {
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
  return response.json();
}

export const REPOS_QUERY_KEY = ["repositories"];

export function runsQueryKey(repoNames: string[]): string[] {
  return ["recent-runs", [...repoNames].sort().join(",")];
}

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
 *
 * Repos are fetched in batches. On first load each batch is published as it
 * arrives, so the UI fills in (with real progress) instead of waiting for
 * the slowest repo.
 */
export function useRecentRuns(
  repoNames: string[],
  options: UseRecentRunsOptions = {}
) {
  const { enabled = true, autoRefresh = false } = options;
  const queryClient = useQueryClient();
  const queryKey = runsQueryKey(repoNames);
  const [progress, setProgress] = useState<RunsProgress>({ done: 0, total: 0 });
  /** Timestamp until which GitHub asked us not to poll; 0 when it hasn't */
  const [pausedUntil, setPausedUntil] = useState(0);
  const latestFetch = useRef(0);

  const query = useQuery<RunsByRepo>({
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

      const fetchId = ++latestFetch.current;
      const isFirstLoad = repoNames.some((name) => !previous[name]);
      const batchSize = isFirstLoad ? FIRST_LOAD_BATCH : REFRESH_BATCH;
      const batches: string[][] = [];
      for (let i = 0; i < repoNames.length; i += batchSize) {
        batches.push(repoNames.slice(i, i + batchSize));
      }

      const next: RunsByRepo = {};
      for (const name of repoNames) {
        if (previous[name]) next[name] = previous[name];
      }

      let done = 0;
      let failed = 0;
      let retryAfter = 0;
      const report = () => {
        // A newer fetch (e.g. the repo list changed) owns the progress now
        if (latestFetch.current === fetchId) {
          setProgress({ done, total: repoNames.length });
        }
      };
      report();

      await mapWithConcurrency(batches, PARALLEL_BATCHES, async (batch) => {
        if (retryAfter > 0) return;
        try {
          const response = await fetchRunsBatch(batch, previous);
          const { results } = response;
          retryAfter = Math.max(retryAfter, response.retryAfter ?? 0);
          for (const name of batch) {
            const result = results[name];
            // Otherwise not modified, or a transient error: keep what we have
            if (result?.status === "ok") {
              next[name] = { etag: result.etag, runs: result.runs };
            }
          }
          if (isFirstLoad) queryClient.setQueryData(queryKey, { ...next });
        } catch (error) {
          // One failed batch shouldn't discard the others
          failed++;
          if (failed === batches.length) throw error;
        }
        done += batch.length;
        report();
      });
      setPausedUntil(retryAfter > 0 ? Date.now() + retryAfter * 1000 : 0);
      return next;
    },
    enabled: enabled && repoNames.length > 0,
    staleTime: 10 * 1000,
    refetchInterval: (query) => {
      if (!autoRefresh) return false;
      const interval = hasActiveRuns(query.state.data)
        ? ACTIVE_RUNS_INTERVAL
        : IDLE_RUNS_INTERVAL;
      return Math.max(interval, pausedUntil - Date.now());
    },
  });

  return { ...query, progress, pausedUntil };
}

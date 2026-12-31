"use client";

import { useEffect, useState } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { clear, createStore, get, set, type UseStore } from "idb-keyval";
import type { GitHubRepository } from "@/types/github";
import {
  REPOS_QUERY_KEY,
  runsQueryKey,
  type RunsByRepo,
} from "@/hooks/use-github-data";

/** Bump when the shape of repos or runs changes, to ignore older copies. */
const VERSION = 1;
const SAVE_DELAY = 1000;
/** Don't hold up the dashboard if the browser's storage is stuck. */
const RESTORE_TIMEOUT = 1000;

interface Snapshot {
  version: number;
  repos: GitHubRepository[];
  reposUpdatedAt: number;
  runs?: RunsByRepo;
  runsUpdatedAt?: number;
}

let store: UseStore | undefined;
function getStore(): UseStore {
  return (store ??= createStore("gha-view", "dashboard"));
}

/**
 * Keeps the last repos and runs (with their ETags) in the browser, per user.
 * A reload then shows the dashboard at once, and refreshing it only costs
 * rate limit for the repos that changed.
 *
 * Returns true once saved data has been restored, or there was none.
 */
export function useDashboardCache(userId: string | undefined): boolean {
  const queryClient = useQueryClient();
  const [restoredFor, setRestoredFor] = useState<string>();

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    restore(queryClient, userId, () => cancelled).finally(() => {
      if (!cancelled) setRestoredFor(userId);
    });
    return () => {
      cancelled = true;
    };
  }, [queryClient, userId]);

  useEffect(() => {
    if (!userId || restoredFor !== userId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      const [name] = event.query.queryKey;
      const isOurs = name === REPOS_QUERY_KEY[0] || name === "recent-runs";
      if (!isOurs || event.type !== "updated") return;
      if (event.action.type !== "success") return;
      clearTimeout(timer);
      timer = setTimeout(() => save(queryClient, userId), SAVE_DELAY);
    });
    return () => {
      unsubscribe();
      clearTimeout(timer);
    };
  }, [queryClient, userId, restoredFor]);

  return !!userId && restoredFor === userId;
}

/** Forget everything we know about the user's repos. Call on sign-out. */
export async function clearDashboardData(
  queryClient: QueryClient
): Promise<void> {
  queryClient.clear();
  try {
    await clear(getStore());
  } catch (error) {
    console.warn("Could not clear saved dashboard data:", error);
  }
}

async function restore(
  queryClient: QueryClient,
  userId: string,
  isCancelled: () => boolean
): Promise<void> {
  try {
    const snapshot = await Promise.race([
      get<Snapshot>(userId, getStore()),
      new Promise<undefined>((resolve) =>
        setTimeout(() => resolve(undefined), RESTORE_TIMEOUT)
      ),
    ]);
    if (isCancelled() || snapshot?.version !== VERSION) return;
    if (queryClient.getQueryData(REPOS_QUERY_KEY)) return;

    queryClient.setQueryData(REPOS_QUERY_KEY, snapshot.repos, {
      updatedAt: snapshot.reposUpdatedAt,
    });
    if (snapshot.runs) {
      const names = snapshot.repos.map((repo) => repo.full_name);
      queryClient.setQueryData(runsQueryKey(names), snapshot.runs, {
        updatedAt: snapshot.runsUpdatedAt,
      });
    }
  } catch (error) {
    // Storage can be unavailable, e.g. in private windows: just load normally
    console.warn("Could not restore saved dashboard data:", error);
  }
}

async function save(queryClient: QueryClient, userId: string): Promise<void> {
  const repos = queryClient.getQueryState<GitHubRepository[]>(REPOS_QUERY_KEY);
  if (!repos?.data) return;
  const names = repos.data.map((repo) => repo.full_name);
  const runs = queryClient.getQueryState<RunsByRepo>(runsQueryKey(names));
  const snapshot: Snapshot = {
    version: VERSION,
    repos: repos.data,
    reposUpdatedAt: repos.dataUpdatedAt,
    runs: runs?.data,
    runsUpdatedAt: runs?.dataUpdatedAt,
  };
  try {
    await set(userId, snapshot, getStore());
  } catch (error) {
    console.warn("Could not save dashboard data:", error);
  }
}

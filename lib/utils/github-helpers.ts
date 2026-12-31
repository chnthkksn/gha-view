import { formatDistanceToNow, format } from "date-fns";
import type {
  GitHubRepository,
  GitHubWorkflowRun,
  WorkflowStats,
} from "@/types/github";

/** How many recent runs we load per repo. */
export const RUNS_PER_REPO = 30;

/**
 * Format a timestamp to relative time (e.g., "2 hours ago")
 */
export function formatRelativeTime(timestamp: string): string {
  return formatDistanceToNow(new Date(timestamp), { addSuffix: true });
}

/**
 * Format a timestamp to a readable time string (e.g., "10:30:45 AM")
 */
export function formatTime(timestamp: number | Date): string {
  return format(new Date(timestamp), "h:mm:ss a");
}

/**
 * Format duration in a human-readable format
 */
export function formatDuration(seconds: number): string {
  if (seconds < 60) {
    return `${seconds}s`;
  }

  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;

  if (minutes < 60) {
    return remainingSeconds > 0
      ? `${minutes}m ${remainingSeconds}s`
      : `${minutes}m`;
  }

  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;

  return remainingMinutes > 0 ? `${hours}h ${remainingMinutes}m` : `${hours}h`;
}

/**
 * Very short relative time for dense lists (e.g., "3h")
 */
export function formatAgo(timestamp: string, now: number): string {
  const seconds = Math.max(0, (now - new Date(timestamp).getTime()) / 1000);
  if (seconds < 60) return "now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  if (seconds < 86400 * 60) return `${Math.floor(seconds / 86400)}d`;
  if (seconds < 86400 * 365) return `${Math.floor(seconds / (86400 * 30))}mo`;
  return `${Math.floor(seconds / (86400 * 365))}y`;
}

/**
 * Get status color for workflow runs
 */
export function getStatusColor(
  status: string,
  conclusion: string | null
): string {
  if (status === "queued") {
    return "bg-muted-foreground";
  }

  if (status === "in_progress") {
    return "bg-warning";
  }

  if (status === "completed") {
    switch (conclusion) {
      case "success":
        return "bg-primary";
      case "failure":
        return "bg-destructive";
      case "cancelled":
        return "bg-muted-foreground";
      case "skipped":
        return "bg-muted-foreground";
      case "timed_out":
        return "bg-warning";
      default:
        return "bg-muted-foreground";
    }
  }

  return "bg-muted-foreground";
}

/**
 * Get status text color for workflow runs (pairs with getStatusColor)
 */
export function getStatusTextColor(
  status: string,
  conclusion: string | null
): string {
  return getStatusColor(status, conclusion).replace("bg-", "text-");
}

/**
 * Get status text for workflow runs
 */
export function getStatusText(
  status: string,
  conclusion: string | null
): string {
  if (status === "queued") {
    return "Queued";
  }

  if (status === "in_progress") {
    return "In Progress";
  }

  if (status === "completed" && conclusion) {
    return (
      conclusion.charAt(0).toUpperCase() + conclusion.slice(1).replace("_", " ")
    );
  }

  return status.charAt(0).toUpperCase() + status.slice(1).replace("_", " ");
}

/** Longest run we treat as real; longer "durations" are stale timestamps. */
const MAX_RUN_DURATION = 24 * 60 * 60;

/** Conclusions that count as a failed run. */
export const FAILED_CONCLUSIONS = new Set(["failure", "timed_out", "startup_failure"]);
/** Conclusions that say nothing about pass/fail, so are left out of rates. */
const UNRATED_CONCLUSIONS = new Set([
  "skipped",
  "neutral",
  "stale",
  "cancelled",
  "action_required",
]);

/** Did this run finish with a result that says pass or fail? */
function isRated(run: GitHubWorkflowRun): boolean {
  return (
    run.status === "completed" &&
    !!run.conclusion &&
    !UNRATED_CONCLUSIONS.has(run.conclusion)
  );
}

export function isFailedRun(run: GitHubWorkflowRun): boolean {
  return isRated(run) && FAILED_CONCLUSIONS.has(run.conclusion ?? "");
}

/**
 * Duration of a run's latest attempt, in seconds.
 *
 * `run_started_at` is reset on re-runs, so this measures the latest attempt
 * rather than time since the run was first created. For completed runs the
 * end is `updated_at`, the closest the runs API gives to a finish time
 * (exact timing needs one extra request per run). Returns null when the
 * duration can't be trusted (negative, or over 24h for a finished run).
 */
export function getRunDuration(
  run: GitHubWorkflowRun,
  now: number = Date.now()
): number | null {
  const start = new Date(run.run_started_at || run.created_at).getTime();
  const end =
    run.status === "completed" ? new Date(run.updated_at).getTime() : now;
  const seconds = Math.round((end - start) / 1000);
  if (!Number.isFinite(seconds) || seconds < 0) return null;
  if (run.status === "completed" && seconds > MAX_RUN_DURATION) return null;
  return seconds;
}

/** Identifies a workflow within its repo. */
export function workflowKey(run: GitHubWorkflowRun): string {
  return `${run.repository.full_name}:${run.workflow_id}`;
}

/**
 * Typical duration of each workflow: the median of its recent successful
 * runs. Failed and cancelled runs stop early, so they would skew it low.
 */
export function typicalDurations(
  runs: GitHubWorkflowRun[]
): Map<string, number> {
  const byWorkflow = new Map<string, number[]>();
  for (const run of runs) {
    if (run.status !== "completed" || run.conclusion !== "success") continue;
    const duration = getRunDuration(run);
    if (!duration) continue;
    const key = workflowKey(run);
    const list = byWorkflow.get(key);
    if (list) list.push(duration);
    else byWorkflow.set(key, [duration]);
  }
  const result = new Map<string, number>();
  for (const [key, durations] of byWorkflow) {
    durations.sort((a, b) => a - b);
    result.set(key, durations[Math.floor(durations.length / 2)]);
  }
  return result;
}

export interface RunSummary {
  /** % of rated completed runs that succeeded; null if there are none */
  successRate: number | null;
  /** % of rated completed runs that failed; null if there are none */
  failureRate: number | null;
  avgDuration: number | null;
  minDuration: number | null;
  maxDuration: number | null;
}

/**
 * Success/failure rates and durations over completed runs. Shared by the
 * overall stats and the per-repo stats so both use the same rules.
 */
export function summarizeRuns(runs: GitHubWorkflowRun[]): RunSummary {
  const completed = runs.filter((run) => run.status === "completed");
  const rated = completed.filter(isRated);
  const pct = (n: number) =>
    rated.length > 0 ? Math.round((n / rated.length) * 100) : null;

  const durations = completed
    .map((run) => getRunDuration(run))
    .filter((d): d is number => d !== null);

  return {
    successRate: pct(rated.filter((r) => r.conclusion === "success").length),
    failureRate: pct(
      rated.filter((r) => FAILED_CONCLUSIONS.has(r.conclusion ?? "")).length
    ),
    avgDuration: durations.length
      ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
      : null,
    minDuration: durations.length ? Math.min(...durations) : null,
    maxDuration: durations.length ? Math.max(...durations) : null,
  };
}

const DAY = 24 * 60 * 60 * 1000;

/**
 * Headline stats for the given repos. Rates and counts cover runs created in
 * the last 24h; average duration covers all loaded runs.
 */
export function calculateWorkflowStats(
  repos: GitHubRepository[],
  now: number = Date.now()
): WorkflowStats {
  const isRecent = (run: GitHubWorkflowRun) =>
    new Date(run.created_at).getTime() > now - DAY;
  const runs = repos.flatMap((repo) => repo.recent_runs ?? []);
  const last24h = runs.filter(isRecent);

  return {
    successRate: summarizeRuns(last24h).successRate,
    failedLast24h: last24h.filter(isFailedRun).length,
    runsLast24h: last24h.length,
    isPartial: repos.some(
      ({ recent_runs: loaded = [] }) =>
        loaded.length >= RUNS_PER_REPO && loaded.every(isRecent)
    ),
    avgDuration: summarizeRuns(runs).avgDuration,
  };
}

export interface FailingWorkflow {
  /** The latest failed run */
  run: GitHubWorkflowRun;
  /** Failures in a row, within the runs we loaded */
  streak: number;
  /** When the first failure of the streak started */
  since: string;
  /** A newer run of the same workflow and branch is queued or running */
  isRetrying: boolean;
}

/** Older failures are usually workflows nobody runs any more. */
export const FAILING_MAX_AGE_DAYS = 30;

/**
 * Workflows that are broken right now: the latest pass-or-fail run on the
 * repo's default branch failed. Most recent failure first.
 */
export function failingWorkflows(
  repos: GitHubRepository[],
  now: number = Date.now()
): FailingWorkflow[] {
  const failing: FailingWorkflow[] = [];
  for (const repo of repos) {
    if (!repo.default_branch) continue;
    const byWorkflow = new Map<number, GitHubWorkflowRun[]>();
    for (const run of repo.recent_runs ?? []) {
      // A fork's pull request can come from a branch with the same name
      if (run.head_branch !== repo.default_branch) continue;
      if (run.event.startsWith("pull_request")) continue;
      const list = byWorkflow.get(run.workflow_id);
      if (list) list.push(run);
      else byWorkflow.set(run.workflow_id, [run]);
    }
    for (const runs of byWorkflow.values()) {
      runs.sort((a, b) => b.created_at.localeCompare(a.created_at));
      const rated = runs.filter(isRated);
      const firstPass = rated.findIndex((run) => !isFailedRun(run));
      const streak = firstPass === -1 ? rated.length : firstPass;
      if (streak === 0) continue;
      const run = rated[0];
      const age = now - new Date(run.created_at).getTime();
      if (age > FAILING_MAX_AGE_DAYS * DAY) continue;
      failing.push({
        run,
        streak,
        since: rated[streak - 1].created_at,
        isRetrying: runs
          .slice(0, runs.indexOf(run))
          .some((newer) => newer.status !== "completed"),
      });
    }
  }
  return failing.sort((a, b) =>
    b.run.created_at.localeCompare(a.run.created_at)
  );
}

/**
 * Matches runs containing every word of the search, in any order, across
 * workflow, repo, branch, commit message and author.
 */
export function runMatcher(
  search: string
): (run: GitHubWorkflowRun) => boolean {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return () => true;
  return (run) => {
    const text = [
      run.name,
      run.repository.full_name,
      run.head_branch,
      run.head_commit?.message,
      run.actor?.login,
    ]
      .join("\n")
      .toLowerCase();
    return words.every((word) => text.includes(word));
  };
}

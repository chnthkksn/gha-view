"use client";

import { Lock } from "lucide-react";
import type { GitHubRepository, GitHubWorkflowRun } from "@/types/github";
import {
  FAILED_CONCLUSIONS,
  formatAgo,
  getStatusColor,
} from "@/lib/utils/github-helpers";
import { useNow } from "@/hooks/use-now";
import { cn } from "@/lib/utils";

const HISTORY_LENGTH = 14;

interface RepoListProps {
  repositories: GitHubRepository[];
  isLoading?: boolean;
  selectedRepo: string | null;
  onRepoClick: (fullName: string) => void;
  className?: string;
}

export function RepoList({
  repositories,
  isLoading,
  selectedRepo,
  onRepoClick,
  className,
}: RepoListProps) {
  const now = useNow(30_000);

  return (
    <section
      aria-labelledby="repos-title"
      className={cn(
        "panel md:sticky md:top-18 md:flex md:max-h-[calc(100dvh-5.5rem)] md:flex-col",
        className
      )}
    >
      <h2 id="repos-title" className="mb-3 flex items-center text-lg font-semibold md:h-9 md:shrink-0">
        Repositories
      </h2>
      {isLoading ? (
        <div className="space-y-2">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="h-14 animate-pulse rounded-md bg-muted" />
          ))}
        </div>
      ) : repositories.length === 0 ? (
        <p className="text-[15px] text-muted-foreground">
          None of your repositories have GitHub Actions workflows yet.
        </p>
      ) : (
        <ul className="-mx-2.5 min-h-0 md:overflow-y-auto [scrollbar-width:thin]">
          {repositories.map((repo) => {
            const isSelected = selectedRepo === repo.full_name;
            const rate = repo.stats?.successRate ?? null;
            return (
              <li
                key={repo.id}
                className="[content-visibility:auto] [contain-intrinsic-size:auto_60px]"
              >
                <button
                  onClick={() => onRepoClick(repo.full_name)}
                  aria-pressed={isSelected}
                  className={cn(
                    "w-full cursor-pointer rounded-md px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                    isSelected ? "bg-accent" : "hover:bg-accent/50"
                  )}
                >
                  <span className="flex items-center gap-1.5">
                    <span className="min-w-0 truncate text-[15px]">
                      <span className="text-muted-foreground">
                        {repo.owner.login}/
                      </span>
                      <span className="font-medium">{repo.name}</span>
                    </span>
                    {repo.private && (
                      <Lock
                        aria-label="Private"
                        className="h-3 w-3 shrink-0 text-muted-foreground"
                      />
                    )}
                    <span className="ml-auto shrink-0 pl-2 text-[13px] text-muted-foreground tabular-nums">
                      {formatAgo(repo.pushed_at || repo.updated_at, now)}
                    </span>
                  </span>
                  <span className="mt-1.5 flex h-4 items-center justify-between">
                    <RunHistory runs={repo.recent_runs} />
                    {rate !== null && (
                      <span className="text-[13px] text-muted-foreground tabular-nums">
                        {rate}% passed
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Last finished runs, oldest first. Failures are taller, not just red. */
function RunHistory({ runs }: { runs?: GitHubWorkflowRun[] }) {
  if (!runs) {
    return <span className="h-2 w-24 animate-pulse rounded bg-muted" />;
  }
  const finished = runs
    .filter((run) => run.status === "completed")
    .slice(0, HISTORY_LENGTH)
    .reverse();
  if (finished.length === 0) {
    return <span className="text-[13px] text-muted-foreground">No runs yet</span>;
  }
  const failed = finished.filter((run) =>
    FAILED_CONCLUSIONS.has(run.conclusion ?? "")
  ).length;
  const summary = `Last ${finished.length} runs: ${failed} failed`;

  return (
    <span
      role="img"
      aria-label={summary}
      title={summary}
      className="flex h-4 items-end gap-0.5"
    >
      {finished.map((run) => (
        <span
          key={run.id}
          className={cn(
            "w-1.5 rounded-[1px]",
            getStatusColor("completed", run.conclusion),
            FAILED_CONCLUSIONS.has(run.conclusion ?? "")
              ? "h-4"
              : run.conclusion === "success"
                ? "h-2.5"
                : "h-1 opacity-60"
          )}
        />
      ))}
    </span>
  );
}

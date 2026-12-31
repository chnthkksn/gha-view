"use client";

import { X } from "lucide-react";
import type { GitHubRepository, WorkflowStats } from "@/types/github";
import { formatDuration } from "@/lib/utils/github-helpers";

interface StatsOverviewProps {
  stats: WorkflowStats;
  repoCount: number;
  isLoading?: boolean;
  /** Set when the numbers (and everything below) cover one repo */
  selectedRepo?: GitHubRepository;
  onClearRepo: () => void;
}

export function StatsOverview({
  stats,
  repoCount,
  isLoading,
  selectedRepo,
  onClearRepo,
}: StatsOverviewProps) {
  // We only load the latest runs per repo, so busy repos can have more
  const count = (n: number) =>
    stats.isPartial ? `${n.toLocaleString()}+` : n.toLocaleString();
  const figures = [
    {
      label: "Pass rate, last 24h",
      value: stats.successRate === null ? "—" : `${stats.successRate}%`,
    },
    { label: "Failed, last 24h", value: count(stats.failedLast24h) },
    { label: "All runs, last 24h", value: count(stats.runsLast24h) },
    {
      label: "Average run",
      value:
        stats.avgDuration === null ? "—" : formatDuration(stats.avgDuration),
    },
  ];

  return (
    <section aria-labelledby="stats-title" className="panel">
      <div className="mb-3 flex h-7 items-center gap-3">
        <h2 id="stats-title" className="min-w-0 truncate text-lg font-semibold">
          {selectedRepo ? selectedRepo.full_name : "All repositories"}
          {!selectedRepo && !isLoading && (
            <span className="ml-2 font-normal text-muted-foreground tabular-nums">
              {repoCount}
            </span>
          )}
        </h2>
        {selectedRepo && (
          <button
            onClick={onClearRepo}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
            Show all
          </button>
        )}
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-4 md:grid-cols-4">
        {figures.map(({ label, value }) => (
          <div key={label} className="flex flex-col-reverse justify-end gap-0.5">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="flex h-8 items-center text-xl font-semibold tracking-tight md:text-2xl">
              {isLoading ? (
                <span className="h-5 w-14 animate-pulse rounded bg-muted" />
              ) : (
                value
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

"use client";

import type { WorkflowStats } from "@/types/github";
import { formatDuration } from "@/lib/utils/github-helpers";

interface StatsOverviewProps {
  stats: WorkflowStats;
  isLoading?: boolean;
}

export function StatsOverview({ stats, isLoading }: StatsOverviewProps) {
  const figures = [
    { label: "Passed, last 24h", value: percent(stats.successRate) },
    { label: "Failed, last 24h", value: percent(stats.failureRate) },
    { label: "Runs, last 24h", value: stats.activeRunsLast24h },
    {
      label: "Average run",
      value:
        stats.avgDuration === null ? "—" : formatDuration(stats.avgDuration),
    },
    { label: "Repositories", value: stats.totalRepos },
  ];

  return (
    <dl className="grid grid-cols-3 gap-x-4 gap-y-5 md:grid-cols-5">
      {figures.map(({ label, value }) => (
        <div key={label} className="flex flex-col-reverse justify-end gap-0.5">
          <dt className="text-[13px] text-muted-foreground md:text-sm">
            {label}
          </dt>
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
  );
}

function percent(rate: number | null): string {
  return rate === null ? "—" : `${rate}%`;
}

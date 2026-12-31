"use client";

import { useState } from "react";
import { ProgressBar } from "@/components/ui/progress-bar";
import { StatusIcon } from "@/components/dashboard/status-icon";
import { useNow } from "@/hooks/use-now";
import type { GitHubWorkflowRun } from "@/types/github";
import {
  formatDuration,
  getRunDuration,
  getStatusText,
  workflowKey,
} from "@/lib/utils/github-helpers";

const COLLAPSED_COUNT = 6;

interface ActiveRunsProps {
  runs: GitHubWorkflowRun[];
  /** Usual duration per workflow, from typicalDurations() */
  typical: Map<string, number>;
  isLoading?: boolean;
}

export function ActiveRuns({ runs, typical, isLoading }: ActiveRunsProps) {
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? runs : runs.slice(0, COLLAPSED_COUNT);

  return (
    <section aria-labelledby="active-runs-title" className="panel">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 id="active-runs-title" className="text-lg font-semibold">
          Running now
          {runs.length > 0 && (
            <span className="ml-2 font-normal text-muted-foreground tabular-nums">
              {runs.length}
            </span>
          )}
        </h2>
        {runs.length > COLLAPSED_COUNT && (
          <button
            onClick={() => setShowAll(!showAll)}
            className="text-sm text-muted-foreground hover:text-foreground cursor-pointer"
          >
            {showAll ? "Show fewer" : `Show all ${runs.length}`}
          </button>
        )}
      </div>

      {runs.length > 0 ? (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3 wide:grid-cols-1">
          {visible.map((run) => (
            <ActiveRun
              key={run.id}
              run={run}
              typical={typical.get(workflowKey(run)) ?? null}
            />
          ))}
        </ul>
      ) : isLoading ? (
        <div className="h-[106px] animate-pulse rounded-lg bg-muted" />
      ) : (
        <p className="text-[15px] text-muted-foreground">
          Nothing is running. New runs show up here with their progress.
        </p>
      )}
    </section>
  );
}

function ActiveRun({
  run,
  typical,
}: {
  run: GitHubWorkflowRun;
  typical: number | null;
}) {
  const now = useNow(1000);
  const isRunning = run.status === "in_progress";
  const elapsed = getRunDuration(run, now) ?? 0;
  const isOverdue = typical !== null && elapsed >= typical;

  let hint = "";
  if (isRunning && typical !== null) {
    hint = isOverdue
      ? `usually ${formatDuration(typical)}`
      : `about ${formatRemaining(typical - elapsed)} left`;
  }

  return (
    <li className="relative min-w-0 rounded-lg border border-border bg-background p-4 transition-colors hover:bg-accent">
      <div className="flex items-center gap-2.5">
        <StatusIcon run={run} />
        <a
          href={run.html_url}
          target="_blank"
          rel="noopener noreferrer"
          className="min-w-0 truncate text-[15px] font-medium after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
        >
          {run.name || "Workflow"}
        </a>
      </div>
      <p className="mt-0.5 truncate pl-[26px] text-sm text-muted-foreground">
        {run.repository.full_name}
        {run.head_branch && ` on ${run.head_branch}`}
      </p>
      {isRunning ? (
        // Past its usual time we can't say how far along it is
        <ProgressBar
          value={typical === null || isOverdue ? null : elapsed / typical}
          label={`${run.name || "Workflow"} progress`}
          className="mt-3"
          barClassName="bg-warning"
        />
      ) : (
        <div className="mt-3 h-1 rounded-full bg-foreground/10" />
      )}
      <div className="mt-2 flex justify-between gap-3 text-sm tabular-nums">
        <span>
          {isRunning
            ? formatDuration(elapsed)
            : `${getStatusText(run.status ?? "", run.conclusion)} for ${formatDuration(elapsed)}`}
        </span>
        <span className="text-muted-foreground">{hint}</span>
      </div>
    </li>
  );
}

/** An estimate, so whole minutes are precise enough above one minute. */
function formatRemaining(seconds: number): string {
  return seconds < 60
    ? `${Math.ceil(seconds / 10) * 10}s`
    : formatDuration(Math.round(seconds / 60) * 60);
}

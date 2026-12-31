"use client";

import { RefreshCw } from "lucide-react";
import { ProgressBar } from "@/components/ui/progress-bar";
import type { RunsProgress } from "@/hooks/use-github-data";
import { formatTime } from "@/lib/utils/github-helpers";
import { cn } from "@/lib/utils";

export type SyncPhase = "session" | "repos" | "runs" | "refreshing" | "idle";

interface SyncStatusProps {
  phase: SyncPhase;
  progress: RunsProgress;
  lastUpdated: number;
  onRefresh: () => void;
}

/**
 * What the dashboard is doing right now. Always takes the same space, so
 * nothing below it moves when loading finishes.
 */
export function SyncStatus({
  phase,
  progress,
  lastUpdated,
  onRefresh,
}: SyncStatusProps) {
  const isFirstLoad = phase === "session" || phase === "repos" || phase === "runs";
  const text = {
    session: "Signing you in",
    repos: "Finding repositories with workflows",
    runs: "Loading workflow runs",
    refreshing: "Checking for new runs",
    idle: lastUpdated > 0 ? `Updated ${formatTime(lastUpdated)}` : "",
  }[phase];
  const value =
    phase === "runs" && progress.total > 0
      ? progress.done / progress.total
      : null;

  return (
    <div>
      <div className="flex h-8 items-center justify-between gap-3 text-sm text-muted-foreground">
        <span role="status" className={cn(isFirstLoad && "text-foreground")}>
          {text}
        </span>
        {phase === "runs" && progress.total > 0 && (
          <span className="tabular-nums">
            {progress.done} of {progress.total} repos
          </span>
        )}
        {!isFirstLoad && (
          <button
            onClick={onRefresh}
            disabled={phase === "refreshing"}
            className="md:hidden -mr-2 flex h-8 w-8 items-center justify-center"
          >
            <RefreshCw
              className={cn("h-4 w-4", phase === "refreshing" && "animate-spin")}
            />
            <span className="sr-only">Refresh</span>
          </button>
        )}
      </div>
      <div className="h-1">
        {phase === "idle" ? (
          <div className="h-px bg-border" />
        ) : (
          <ProgressBar
            value={value}
            label={text}
            className={cn(!isFirstLoad && "h-px")}
            barClassName="duration-300 ease-out"
          />
        )}
      </div>
    </div>
  );
}

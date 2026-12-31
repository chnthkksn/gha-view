"use client";

import { useState } from "react";
import { StatusIcon } from "@/components/dashboard/status-icon";
import { useNow } from "@/hooks/use-now";
import {
  FAILING_MAX_AGE_DAYS,
  formatAgo,
  type FailingWorkflow,
} from "@/lib/utils/github-helpers";

const COLLAPSED_COUNT = 4;

export function FailingWorkflows({ failing }: { failing: FailingWorkflow[] }) {
  const [showAll, setShowAll] = useState(false);
  const now = useNow(30_000);

  if (failing.length === 0) return null;
  const visible = showAll ? failing : failing.slice(0, COLLAPSED_COUNT);

  return (
    <section aria-labelledby="failing-title" className="panel">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2
          id="failing-title"
          title={`Latest run on the default branch failed, in the last ${FAILING_MAX_AGE_DAYS} days`}
          className="text-lg font-semibold"
        >
          Needs attention
          <span className="ml-2 font-normal text-muted-foreground tabular-nums">
            {failing.length}
          </span>
        </h2>
        {failing.length > COLLAPSED_COUNT && (
          <button
            onClick={() => setShowAll(!showAll)}
            className="cursor-pointer text-sm text-muted-foreground hover:text-foreground"
          >
            {showAll ? "Show fewer" : `Show all ${failing.length}`}
          </button>
        )}
      </div>
      <ul className="grid gap-x-3 gap-y-2 md:grid-cols-2 wide:grid-cols-1">
        {visible.map(({ run, streak, since, isRetrying }) => (
          <li
            key={run.id}
            className="relative flex min-w-0 items-center gap-3 rounded-lg bg-destructive/10 px-4 py-3 transition-colors hover:bg-destructive/15"
          >
            <StatusIcon run={run} />
            <div className="min-w-0 flex-1">
              <a
                href={run.html_url}
                target="_blank"
                rel="noopener noreferrer"
                className="block truncate text-[15px] font-medium after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
              >
                {run.name || "Workflow"}
              </a>
              <p className="truncate text-sm text-muted-foreground">
                {run.repository.full_name} on {run.head_branch}
              </p>
            </div>
            <div className="shrink-0 text-right text-sm tabular-nums">
              <p>{streak === 1 ? "Failed" : `Failed ${streak} times`}</p>
              <p className="text-muted-foreground">
                {isRetrying ? "Running again" : describeAge(since, now, streak)}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function describeAge(since: string, now: number, streak: number): string {
  const age = formatAgo(since, now);
  if (age === "now") return "Just now";
  return streak === 1 ? `${age} ago` : `Over ${age}`;
}

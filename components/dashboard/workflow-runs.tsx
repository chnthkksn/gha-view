"use client";

import { useMemo, useState } from "react";
import { ExternalLink, GitBranch, Search, X } from "lucide-react";
import { StatusIcon } from "@/components/dashboard/status-icon";
import { useNow } from "@/hooks/use-now";
import type { GitHubRepository, GitHubWorkflowRun } from "@/types/github";
import {
  FAILED_CONCLUSIONS,
  formatAgo,
  formatDuration,
  getRunDuration,
} from "@/lib/utils/github-helpers";
import { cn } from "@/lib/utils";

/** Rows added at a time. Rendering every run at once makes the page crawl. */
const PAGE_SIZE = 50;

const FILTERS = [
  { id: "all", label: "All" },
  { id: "failed", label: "Failed" },
  { id: "passed", label: "Passed" },
] as const;
type Filter = (typeof FILTERS)[number]["id"];

const ROW_COLUMNS =
  "xl:grid-cols-[1rem_minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,0.8fr)_4.5rem_2.5rem]";

interface WorkflowRunsProps {
  /** Finished runs, newest first */
  runs: GitHubWorkflowRun[];
  isLoading?: boolean;
  selectedRepo?: GitHubRepository;
  onClearRepo: () => void;
}

export function WorkflowRuns({
  runs,
  isLoading,
  selectedRepo,
  onClearRepo,
}: WorkflowRunsProps) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const filteredRuns = useMemo(() => {
    const query = search.trim().toLowerCase();
    return runs.filter((run) => {
      if (filter === "passed" && run.conclusion !== "success") return false;
      if (filter === "failed" && !FAILED_CONCLUSIONS.has(run.conclusion ?? ""))
        return false;
      if (!query) return true;
      return [
        run.name,
        run.repository.full_name,
        run.head_branch,
        run.head_commit?.message,
        run.actor?.login,
      ].some((text) => text?.toLowerCase().includes(query));
    });
  }, [runs, search, filter]);

  return (
    <section aria-labelledby="runs-title" className="min-w-0">
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-3">
        <h2 id="runs-title" className="text-lg font-semibold">
          Finished runs
          {(!isLoading || runs.length > 0) && (
            <span className="ml-2 font-normal text-muted-foreground tabular-nums">
              {filteredRuns.length.toLocaleString()}
            </span>
          )}
        </h2>
        <div className="flex w-full items-center gap-2 sm:ml-auto sm:w-auto">
          <div role="group" aria-label="Filter by result" className="flex">
            {FILTERS.map(({ id, label }) => (
              <button
                key={id}
                onClick={() => setFilter(id)}
                aria-pressed={filter === id}
                className={cn(
                  "h-9 cursor-pointer rounded-md px-2.5 text-sm transition-colors",
                  filter === id
                    ? "bg-accent text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="relative min-w-0 flex-1 sm:w-56 sm:flex-none">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              id="run-search"
              type="search"
              aria-label="Search runs"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search runs"
              className="h-9 w-full rounded-md border border-input bg-transparent pl-8 pr-2 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring md:text-sm"
            />
          </div>
        </div>
      </div>

      {selectedRepo && (
        <SelectedRepo repo={selectedRepo} onClear={onClearRepo} />
      )}

      {filteredRuns.length > 0 ? (
        // Remounting on a new filter starts again from the first page
        <RunRows
          key={`${filter}|${search}|${selectedRepo?.id}`}
          runs={filteredRuns}
        />
      ) : isLoading ? (
        <div className="divide-y divide-border border-y border-border">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="flex h-[58px] items-center gap-3">
              <div className="h-4 w-4 animate-pulse rounded-full bg-muted" />
              <div className="h-3 w-2/5 animate-pulse rounded bg-muted" />
              <div className="ml-auto h-3 w-16 animate-pulse rounded bg-muted" />
            </div>
          ))}
        </div>
      ) : (
        <p className="border-y border-border py-12 text-center text-[15px] text-muted-foreground">
          {runs.length > 0
            ? "No runs match. Try a different search or filter."
            : "No finished runs yet."}
        </p>
      )}
    </section>
  );
}

function SelectedRepo({
  repo,
  onClear,
}: {
  repo: GitHubRepository;
  onClear: () => void;
}) {
  const { stats } = repo;
  return (
    <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md bg-card px-3 py-2 text-sm">
      <a
        href={repo.html_url}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-w-0 items-center gap-1.5 font-medium hover:underline"
      >
        <span className="truncate">{repo.full_name}</span>
        <ExternalLink className="h-3 w-3 shrink-0 text-muted-foreground" />
      </a>
      {stats?.avgDuration != null && (
        <span className="text-muted-foreground tabular-nums">
          Average {formatDuration(stats.avgDuration)}, from{" "}
          {formatDuration(stats.minDuration ?? 0)} to{" "}
          {formatDuration(stats.maxDuration ?? 0)}
        </span>
      )}
      <button
        onClick={onClear}
        className="ml-auto inline-flex cursor-pointer items-center gap-1 text-muted-foreground hover:text-foreground"
      >
        <X className="h-3.5 w-3.5" />
        Show all repos
      </button>
    </div>
  );
}

function RunRows({ runs }: { runs: GitHubWorkflowRun[] }) {
  const [limit, setLimit] = useState(PAGE_SIZE);
  const now = useNow(30_000);
  const remaining = runs.length - limit;

  return (
    <>
      <ul className="divide-y divide-border border-y border-border">
        {runs.slice(0, limit).map((run) => (
          <RunRow key={run.id} run={run} now={now} />
        ))}
      </ul>
      {remaining > 0 && (
        <button
          onClick={() => setLimit(limit + PAGE_SIZE)}
          className="mt-3 h-11 w-full cursor-pointer rounded-md text-[15px] text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
        >
          Show {Math.min(PAGE_SIZE, remaining)} more
        </button>
      )}
    </>
  );
}

function RunRow({ run, now }: { run: GitHubWorkflowRun; now: number }) {
  const duration = getRunDuration(run);
  const commit = run.head_commit?.message.split("\n")[0];
  const repoUrl = `https://github.com/${run.repository.full_name}`;

  return (
    <li
      className={cn(
        "relative grid grid-cols-[1rem_minmax(0,1fr)_auto] items-center gap-x-3 py-2.5 text-sm transition-colors hover:bg-card xl:gap-x-4",
        ROW_COLUMNS
      )}
    >
      <StatusIcon run={run} />
      <div className="min-w-0">
        <a
          href={run.html_url}
          target="_blank"
          rel="noopener noreferrer"
          className="block truncate text-[15px] font-medium after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
        >
          {run.name || "Workflow"}
        </a>
        <p className="truncate text-muted-foreground xl:hidden">
          {run.repository.full_name}
          {run.head_branch && ` on ${run.head_branch}`}
        </p>
        <p className="hidden truncate text-muted-foreground xl:block">
          {[commit, run.actor?.login].filter(Boolean).join(" by ")}
        </p>
      </div>
      <a
        href={repoUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="relative z-10 hidden w-fit max-w-full truncate text-muted-foreground hover:text-foreground hover:underline xl:block"
      >
        {run.repository.full_name}
      </a>
      {run.head_branch ? (
        <a
          href={`${repoUrl}/tree/${run.head_branch}`}
          target="_blank"
          rel="noopener noreferrer"
          title={run.head_branch}
          className="relative z-10 hidden w-fit max-w-full items-center gap-1.5 text-muted-foreground hover:text-foreground xl:flex"
        >
          <GitBranch className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate font-mono text-[13px]">{run.head_branch}</span>
        </a>
      ) : (
        <span className="hidden xl:block" />
      )}
      <div className="text-right tabular-nums xl:contents">
        <p className="xl:text-right">
          {duration === null ? "—" : formatDuration(duration)}
        </p>
        <p
          className="text-muted-foreground xl:text-right"
          title={new Date(run.created_at).toLocaleString()}
        >
          {formatAgo(run.created_at, now)}
        </p>
      </div>
    </li>
  );
}

"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { Command } from "cmdk";
import {
  FolderGit2,
  ListFilter,
  LayoutDashboard,
  RefreshCw,
  Search,
  Shield,
  SunMoon,
  User,
  type LucideIcon,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import type { GitHubWorkflowRun } from "@/types/github";
import { StatusIcon } from "@/components/dashboard/status-icon";
import { useDashboard, useDashboardView } from "@/contexts/dashboard-context";
import { useRecentRuns, useRepositories } from "@/hooks/use-github-data";
import { formatAgo, runMatcher } from "@/lib/utils/github-helpers";
import { cn } from "@/lib/utils";

const OPEN_EVENT = "open-command-menu";
const MAX_REPOS = 6;
const MAX_RUNS = 8;

export function openCommandMenu() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

/** Search everything from any dashboard page: Ctrl K, ⌘K, or /. */
export function CommandMenu() {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const isShortcut =
        (event.metaKey || event.ctrlKey) &&
        !event.shiftKey &&
        !event.altKey &&
        event.key.toLowerCase() === "k";
      if (isShortcut) {
        event.preventDefault();
        setIsOpen((open) => !open);
      } else if (event.key === "/" && !isTyping(event.target)) {
        event.preventDefault();
        setIsOpen(true);
      }
    };
    const onOpen = () => setIsOpen(true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(OPEN_EVENT, onOpen);
    };
  }, []);

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogContent
        showCloseButton={false}
        className="top-[12dvh] block translate-y-0 overflow-hidden bg-popover p-0 sm:max-w-xl"
      >
        <DialogTitle className="sr-only">Search</DialogTitle>
        <DialogDescription className="sr-only">
          Find repositories, workflow runs and pages
        </DialogDescription>
        <CommandMenuContent close={() => setIsOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

/** Mounted only while open, so searching costs nothing the rest of the time. */
function CommandMenuContent({ close }: { close: () => void }) {
  const [search, setSearch] = useState("");
  const [now] = useState(() => Date.now());
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const { onRefresh } = useDashboard();
  const { canFetch, setSelectedRepo, setRunSearch, setMobileView } =
    useDashboardView();

  const { data: repos, isPending } = useRepositories({ enabled: canFetch });
  const repoNames = useMemo(
    () => (repos ?? []).map((repo) => repo.full_name),
    [repos]
  );
  const { data: runsByRepo } = useRecentRuns(repoNames, { enabled: canFetch });

  const runs = useMemo(
    () =>
      Object.values(runsByRepo ?? {})
        .flatMap((entry) => entry.runs)
        .sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [runsByRepo]
  );

  const query = search.trim();
  const matchingRuns = useMemo(
    () => (query ? runs.filter(runMatcher(query)) : []),
    [runs, query]
  );
  const words = query.toLowerCase().split(/\s+/);
  const matchesWords = (text: string) =>
    words.every((word) => text.toLowerCase().includes(word));
  const matchingRepos = (repos ?? [])
    .filter((repo) => matchesWords(repo.full_name))
    .slice(0, MAX_REPOS);

  const showDashboard = (repo: string | null, runSearch: string) => {
    setSelectedRepo(repo);
    setRunSearch(runSearch);
    setMobileView("runs");
    router.push("/dashboard");
  };

  const actions: { label: string; Icon: LucideIcon; run: () => void }[] = [
    {
      label: "Go to dashboard",
      Icon: LayoutDashboard,
      run: () => showDashboard(null, ""),
    },
    {
      label: "Go to profile",
      Icon: User,
      run: () => router.push("/dashboard/profile"),
    },
    {
      label: "Go to security",
      Icon: Shield,
      run: () => router.push("/dashboard/security"),
    },
    {
      label: `Switch to ${resolvedTheme === "light" ? "dark" : "light"} mode`,
      Icon: SunMoon,
      run: () => setTheme(resolvedTheme === "light" ? "dark" : "light"),
    },
    ...(onRefresh
      ? [{ label: "Refresh runs", Icon: RefreshCw, run: onRefresh }]
      : []),
  ];
  const matchingActions = actions.filter(({ label }) => matchesWords(label));

  const select = (run: () => void) => () => {
    close();
    run();
  };

  return (
    // We filter ourselves: there can be thousands of runs
    <Command shouldFilter={false} label="Search">
      <div className="flex items-center gap-3 border-b border-border px-4">
        <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
        <Command.Input
          value={search}
          onValueChange={setSearch}
          placeholder="Search repos, runs, branches, commits"
          className="h-13 w-full bg-transparent text-base outline-none placeholder:text-muted-foreground"
        />
      </div>
      <Command.List className="max-h-[min(60dvh,26rem)] overflow-y-auto overscroll-contain p-2 [scrollbar-width:thin]">
        <Command.Empty className="py-10 text-center text-[15px] text-muted-foreground">
          {isPending ? "Loading your repositories" : `Nothing matches "${query}"`}
        </Command.Empty>

        {matchingRepos.length > 0 && (
          <Group heading="Repositories">
            {matchingRepos.map((repo) => (
              <Item
                key={repo.id}
                value={`repo-${repo.id}`}
                onSelect={select(() => showDashboard(repo.full_name, ""))}
              >
                <FolderGit2 className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="truncate">{repo.full_name}</span>
              </Item>
            ))}
          </Group>
        )}

        {matchingRuns.length > 0 && (
          <Group heading="Runs">
            {matchingRuns.slice(0, MAX_RUNS).map((run) => (
              <Item
                key={run.id}
                value={`run-${run.id}`}
                onSelect={select(() =>
                  window.open(run.html_url, "_blank", "noopener,noreferrer")
                )}
              >
                <StatusIcon run={run} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">
                    {run.name || "Workflow"}
                  </span>
                  <span className="block truncate text-sm text-muted-foreground">
                    {describeRun(run, words)}
                  </span>
                </span>
                <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                  {formatAgo(run.created_at, now)}
                </span>
              </Item>
            ))}
            {matchingRuns.length > MAX_RUNS && (
              <Item
                value="all-runs"
                onSelect={select(() => showDashboard(null, query))}
              >
                <ListFilter className="h-4 w-4 shrink-0 text-muted-foreground" />
                Show all {matchingRuns.length.toLocaleString()} matching runs
              </Item>
            )}
          </Group>
        )}

        {matchingActions.length > 0 && (
          <Group heading="Actions">
            {matchingActions.map(({ label, Icon, run }) => (
              <Item key={label} value={label} onSelect={select(run)}>
                <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                {label}
              </Item>
            ))}
          </Group>
        )}
      </Command.List>
    </Command>
  );
}

/** Repo and branch, or the commit message when that's what matched. */
function describeRun(run: GitHubWorkflowRun, words: string[]): string {
  const place = run.head_branch
    ? `${run.repository.full_name} on ${run.head_branch}`
    : run.repository.full_name;
  const commit = run.head_commit?.message.split("\n")[0] ?? "";
  const visible = `${run.name} ${place}`.toLowerCase();
  const matchedCommit = words.some(
    (word) => !visible.includes(word) && commit.toLowerCase().includes(word)
  );
  return matchedCommit ? `${run.repository.full_name}: ${commit}` : place;
}

function Group(props: React.ComponentProps<typeof Command.Group>) {
  return (
    <Command.Group
      {...props}
      className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[13px] [&_[cmdk-group-heading]]:text-muted-foreground"
    />
  );
}

function Item({
  className,
  ...props
}: React.ComponentProps<typeof Command.Item>) {
  return (
    <Command.Item
      {...props}
      className={cn(
        "flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2.5 py-1.5 text-[15px] data-[selected=true]:bg-accent",
        className
      )}
    />
  );
}

const subscribeNever = () => () => {};

/** The header's search box: looks like an input, opens the menu. */
export function CommandMenuButton() {
  // The server can't know the platform, so it leaves the hint out
  const shortcut = useSyncExternalStore(
    subscribeNever,
    () => (/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K"),
    () => ""
  );

  return (
    <button
      onClick={openCommandMenu}
      aria-label="Search"
      aria-keyshortcuts="Control+K Meta+K"
      className="flex h-8 cursor-pointer items-center gap-2 rounded-md border border-input px-2.5 text-sm text-muted-foreground transition-colors hover:text-foreground lg:w-48"
    >
      <Search className="h-4 w-4" />
      <span className="hidden lg:inline">Search</span>
      <kbd className="ml-auto hidden font-sans text-[13px] lg:inline">
        {shortcut}
      </kbd>
    </button>
  );
}

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  );
}

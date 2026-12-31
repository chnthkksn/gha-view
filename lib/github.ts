import { Octokit, RequestError } from "octokit";
import { RUNS_PER_REPO } from "@/lib/utils/github-helpers";
import { mapWithConcurrency } from "@/lib/utils/concurrency";
import type { GitHubRepository, GitHubWorkflowRun } from "@/types/github";

export class GitHubClient {
  private octokit: Octokit;

  constructor(accessToken: string) {
    this.octokit = new Octokit({
      auth: accessToken,
      // The bundled throttling starts at most one GraphQL request per second,
      // shared by every user of this server process, which made discovery take
      // seconds per org. We cap concurrency ourselves (ORG_CONCURRENCY, and
      // CONCURRENCY in /api/runs) and stop when GitHub says to (rateLimitDelay).
      throttle: { enabled: false },
      retry: { doNotRetry: [400, 401, 403, 404, 410, 422, 429, 451] },
    });
  }

  /**
   * Discover repositories that have GitHub Actions workflows.
   *
   * Uses GraphQL to check for a .github/workflows directory without one REST
   * call per repo. Pages through the viewer's affiliated repos AND every
   * organization's repos, so org repos aren't silently capped.
   *
   * Returns repo metadata only: runs are fetched separately (see
   * getRecentRuns) so the repo list can be cached much longer than runs.
   */
  async getRepositoriesWithActions(): Promise<GitHubRepository[]> {
    try {
      const [viewerRepos, orgRepos] = await Promise.all([
        this.paginateRepos(VIEWER_REPOS_QUERY, {}, (d) =>
          (d as { viewer?: { repositories?: Connection<RepoNode> } })?.viewer
            ?.repositories
        ),
        this.getOrganizationRepos(),
      ]);

      // Deduplicate by ID: org repos overlap with the viewer's affiliated repos
      const unique = new Map<number, RepoNode>();
      for (const node of [...viewerRepos, ...orgRepos]) {
        if (node?.databaseId != null) unique.set(node.databaseId, node);
      }

      return Array.from(unique.values())
        .filter((repo) => !!repo.hasWorkflows)
        .sort(
          (a, b) =>
            new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
        )
        .map(toRepository);
    } catch (error) {
      console.error("GraphQL repo discovery failed:", error);
      throw error;
    }
  }

  /**
   * Repos of every organization the viewer belongs to, fully paginated
   * (bounded by MAX_PAGES per connection).
   */
  private async getOrganizationRepos(): Promise<RepoNode[]> {
    const orgs: string[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < MAX_PAGES; page++) {
      const data = (await this.graphqlPartial(VIEWER_ORGS_QUERY, {
        cursor,
      })) as {
        viewer?: { organizations?: Connection<{ login: string } | null> };
      } | null;
      const conn = data?.viewer?.organizations;
      for (const org of conn?.nodes ?? []) if (org?.login) orgs.push(org.login);
      if (!conn?.pageInfo?.hasNextPage) break;
      cursor = conn.pageInfo.endCursor;
    }

    const perOrg = await mapWithConcurrency(orgs, ORG_CONCURRENCY, (login) =>
      this.paginateRepos(
        ORG_REPOS_QUERY,
        { login },
        (d) =>
          (d as { organization?: { repositories?: Connection<RepoNode> } })
            ?.organization?.repositories
      ).catch((error) => {
        // e.g. the org restricts OAuth app access; skip it, keep the others
        console.warn(
          `Skipping repos for org ${login}:`,
          (error as Error)?.message
        );
        return [] as RepoNode[];
      })
    );
    return perOrg.flat();
  }

  private async paginateRepos(
    query: string,
    variables: Record<string, unknown>,
    pick: (data: unknown) => Connection<RepoNode> | undefined
  ): Promise<RepoNode[]> {
    const nodes: RepoNode[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < MAX_PAGES; page++) {
      const data = await this.graphqlPartial(query, { ...variables, cursor });
      const conn = pick(data);
      nodes.push(...(conn?.nodes ?? []).filter((n): n is RepoNode => !!n));
      if (!conn?.pageInfo?.hasNextPage) break;
      cursor = conn.pageInfo.endCursor;
    }
    return nodes;
  }

  /**
   * Run a GraphQL query, keeping partial data when some nodes error
   * (e.g. one inaccessible org/repo) instead of failing the whole request.
   */
  private async graphqlPartial(
    query: string,
    variables: Record<string, unknown>
  ): Promise<unknown> {
    try {
      return await this.octokit.graphql(query, variables);
    } catch (error) {
      const partial = error as {
        data?: unknown;
        errors?: { message?: string }[];
      };
      if (partial?.data) {
        console.warn(
          "GraphQL returned partial data:",
          partial.errors?.[0]?.message
        );
        return partial.data;
      }
      throw error;
    }
  }

  /**
   * Fetch recent runs for one repo using a conditional request.
   * With a matching ETag GitHub answers 304, which does not count against
   * the primary rate limit, and we report `notModified` so the caller keeps
   * what it already has.
   */
  async getRecentRuns(
    owner: string,
    repo: string,
    etag?: string
  ): Promise<RecentRunsResult> {
    try {
      const response = await this.octokit.rest.actions.listWorkflowRunsForRepo(
        {
          owner,
          repo,
          per_page: RUNS_PER_REPO,
          headers: etag ? { "if-none-match": etag } : {},
        }
      );
      return {
        notModified: false,
        etag: response.headers.etag,
        runs: response.data.workflow_runs.map(trimRun),
      };
    } catch (error) {
      if (error instanceof RequestError && error.status === 304) {
        return { notModified: true };
      }
      throw error;
    }
  }

  /**
   * Current REST rate limit for this token (the call itself is free).
   */
  async getRateLimit() {
    const response = await this.octokit.rest.rateLimit.get();
    return response.data;
  }
}

/**
 * Seconds to wait if GitHub refused a request over a rate limit (primary or
 * secondary), or null for any other error.
 */
export function rateLimitDelay(error: unknown): number | null {
  if (!(error instanceof RequestError)) return null;
  if (error.status !== 403 && error.status !== 429) return null;
  const headers = error.response?.headers ?? {};
  if (headers["retry-after"]) return Number(headers["retry-after"]) || 60;
  if (headers["x-ratelimit-remaining"] === "0") {
    const reset = Number(headers["x-ratelimit-reset"]) * 1000;
    return Math.max(1, Math.ceil((reset - Date.now()) / 1000)) || 60;
  }
  return error.status === 429 || /rate limit/i.test(error.message) ? 60 : null;
}

/**
 * Create a GitHub client instance with the user's access token
 */
export function createGitHubClient(accessToken: string): GitHubClient {
  return new GitHubClient(accessToken);
}

// ---------------------------------------------------------------------------
// Repo discovery helpers
// ---------------------------------------------------------------------------

/** Max pages (of 100) per GraphQL connection, i.e. 1000 repos per source. */
const MAX_PAGES = 10;
const ORG_CONCURRENCY = 4;

const REPO_FRAGMENT = `
  fragment RepoFragment on Repository {
    databaseId
    name
    description
    url
    updatedAt
    pushedAt
    isPrivate
    stargazerCount
    owner {
      login
      avatarUrl
      __typename
    }
    defaultBranchRef { name }
    hasWorkflows: object(expression: "HEAD:.github/workflows") {
      ... on Tree {
        oid
      }
    }
  }
`;

const VIEWER_REPOS_QUERY = `
  query($cursor: String) {
    viewer {
      repositories(
        first: 100
        after: $cursor
        orderBy: { field: UPDATED_AT, direction: DESC }
        ownerAffiliations: [OWNER, ORGANIZATION_MEMBER, COLLABORATOR]
      ) {
        pageInfo { hasNextPage endCursor }
        nodes { ...RepoFragment }
      }
    }
  }
  ${REPO_FRAGMENT}
`;

const VIEWER_ORGS_QUERY = `
  query($cursor: String) {
    viewer {
      organizations(first: 100, after: $cursor) {
        pageInfo { hasNextPage endCursor }
        nodes { login }
      }
    }
  }
`;

const ORG_REPOS_QUERY = `
  query($login: String!, $cursor: String) {
    organization(login: $login) {
      repositories(
        first: 100
        after: $cursor
        orderBy: { field: UPDATED_AT, direction: DESC }
      ) {
        pageInfo { hasNextPage endCursor }
        nodes { ...RepoFragment }
      }
    }
  }
  ${REPO_FRAGMENT}
`;

interface Connection<T> {
  pageInfo?: { hasNextPage: boolean; endCursor: string | null };
  nodes?: (T | null)[];
}

interface RepoNode {
  databaseId: number;
  name: string;
  description: string | null;
  url: string;
  updatedAt: string;
  pushedAt: string;
  isPrivate: boolean;
  stargazerCount: number;
  owner: { login: string; avatarUrl: string; __typename: string };
  defaultBranchRef: { name: string } | null;
  hasWorkflows: unknown;
}

export type RecentRunsResult =
  | { notModified: true }
  | { notModified: false; etag?: string; runs: GitHubWorkflowRun[] };

function toRepository(repo: RepoNode): GitHubRepository {
  return {
    id: repo.databaseId,
    name: repo.name,
    full_name: `${repo.owner.login}/${repo.name}`,
    description: repo.description,
    private: repo.isPrivate,
    html_url: repo.url,
    updated_at: repo.updatedAt,
    pushed_at: repo.pushedAt,
    default_branch: repo.defaultBranchRef?.name,
    language: null,
    stargazers_count: repo.stargazerCount,
    has_actions: true,
    owner: {
      login: repo.owner.login,
      avatar_url: repo.owner.avatarUrl,
      type: repo.owner.__typename,
    },
  };
}

/** Keep only the run fields the UI uses: full run objects are very large. */
type ApiWorkflowRun = Awaited<
  ReturnType<Octokit["rest"]["actions"]["listWorkflowRunsForRepo"]>
>["data"]["workflow_runs"][number];

export function trimRun(run: ApiWorkflowRun): GitHubWorkflowRun {
  return {
    id: run.id,
    name: run.name ?? null,
    head_branch: run.head_branch ?? null,
    head_sha: run.head_sha,
    status: run.status ?? null,
    conclusion: run.conclusion ?? null,
    workflow_id: run.workflow_id,
    html_url: run.html_url,
    created_at: run.created_at,
    updated_at: run.updated_at,
    run_started_at: run.run_started_at ?? undefined,
    run_number: run.run_number,
    event: run.event,
    repository: {
      name: run.repository?.name,
      full_name: run.repository?.full_name,
    },
    head_commit: run.head_commit
      ? {
          message: run.head_commit.message,
          author: run.head_commit.author
            ? { name: run.head_commit.author.name, email: "" }
            : null,
        }
      : null,
    actor: run.actor
      ? { login: run.actor.login, avatar_url: run.actor.avatar_url }
      : null,
  };
}

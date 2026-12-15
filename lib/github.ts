import { Octokit, RequestError } from "octokit";
import type {
  GitHubRepository,
  GitHubWorkflowRun,
  GitHubWorkflow,
  WorkflowRunsResponse,
} from "@/types/github";

export class GitHubClient {
  private octokit: Octokit;

  constructor(accessToken: string) {
    this.octokit = new Octokit({
      auth: accessToken,
    });
  }

  /**
   * Get all repositories the user has access to
   */
  async getRepositories(params?: {
    type?: "all" | "owner" | "public" | "private" | "member";
    sort?: "created" | "updated" | "pushed" | "full_name";
    per_page?: number;
    page?: number;
  }): Promise<GitHubRepository[]> {
    const response = await this.octokit.rest.repos.listForAuthenticatedUser({
      type: params?.type || "all",
      sort: params?.sort || "updated",
      per_page: params?.per_page || 100,
      page: params?.page || 1,
    });

    return response.data as unknown as GitHubRepository[];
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
      console.error("GraphQL repo discovery failed, falling back to REST:", error);
      return this.getRepositoriesWithActionsREST();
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
   * Fallback REST implementation (Original N+1 logic but optimized with batching)
   */
  async getRepositoriesWithActionsREST(): Promise<GitHubRepository[]> {
    // Get fewer repos to reduce API calls
    const repos = await this.getRepositories({
      sort: "updated",
      per_page: 20, // Reduced from 50 to avoid rate limits
    });

    const reposWithActions: GitHubRepository[] = [];

    // Process repos sequentially in small batches to avoid rate limits
    const batchSize = 3;
    for (let i = 0; i < repos.length; i += batchSize) {
      const batch = repos.slice(i, i + batchSize);

      const results = await Promise.all(
        batch.map(async (repo) => {
          try {
            const workflows = await this.getWorkflows(
              repo.owner.login,
              repo.name
            );

            if (workflows.length > 0) {
              return { ...repo, has_actions: true as const };
            }
            return null;
          } catch (error: any) {
            // Log rate limit errors but continue
            if (error?.status === 403) {
              console.warn(`Rate limited for ${repo.full_name}`);
            }
            return null;
          }
        })
      );

      reposWithActions.push(
        ...results.filter(
          (repo): repo is GitHubRepository & { has_actions: true } =>
            repo !== null
        )
      );

      // Add a small delay between batches to avoid rate limits
      if (i + batchSize < repos.length) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }

    return reposWithActions;
  }

  /**
   * Get workflows for a specific repository
   */
  async getWorkflows(owner: string, repo: string): Promise<GitHubWorkflow[]> {
    try {
      const response = await this.octokit.rest.actions.listRepoWorkflows({
        owner,
        repo,
      });
      return response.data.workflows as unknown as GitHubWorkflow[];
    } catch {
      return [];
    }
  }

  /**
   * Get workflow runs for a specific repository
   */
  async getWorkflowRuns(
    owner: string,
    repo: string,
    params?: {
      status?: "queued" | "in_progress" | "completed";
      per_page?: number;
      page?: number;
    }
  ): Promise<WorkflowRunsResponse> {
    const response = await this.octokit.rest.actions.listWorkflowRunsForRepo({
      owner,
      repo,
      status: params?.status,
      per_page: params?.per_page || 30,
      page: params?.page || 1,
    });

    return response.data as unknown as WorkflowRunsResponse;
  }

  /**
   * Get all workflow runs across all repositories with Actions
   */
  async getAllWorkflowRuns(params?: {
    status?: "queued" | "in_progress" | "completed";
    limit?: number;
  }): Promise<GitHubWorkflowRun[]> {
    // This now uses the optimized GraphQL fetching for the repo list!
    const repos = await this.getRepositoriesWithActions();
    const allRuns: GitHubWorkflowRun[] = [];

    // Process in batches to avoid overwhelming the API
    const batchSize = 5;
    for (let i = 0; i < repos.length; i += batchSize) {
      const batch = repos.slice(i, i + batchSize);
      await Promise.all(
        batch.map(async (repo) => {
          try {
            const { workflow_runs } = await this.getWorkflowRuns(
              repo.owner.login,
              repo.name,
              {
                status: params?.status,
                per_page: 5, // Just get recent few
              }
            );
            allRuns.push(...workflow_runs);
          } catch (error) {
            console.error(`Error fetching runs for ${repo.full_name}:`, error);
          }
        })
      );
    }

    // Sort by most recent first
    allRuns.sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );

    return params?.limit ? allRuns.slice(0, params.limit) : allRuns;
  }

  /**
   * Get currently running workflow runs
   */
  async getRunningWorkflows(): Promise<GitHubWorkflowRun[]> {
    return this.getAllWorkflowRuns({ status: "in_progress" });
  }

  /**
   * Get authenticated user info
   */
  async getUser() {
    const response = await this.octokit.rest.users.getAuthenticated();
    return response.data;
  }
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
const RUNS_PER_REPO = 30;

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

export async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return results;
}

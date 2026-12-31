// GitHub API Types

export interface GitHubRepository {
  id: number;
  name: string;
  full_name: string;
  description: string | null;
  private: boolean;
  html_url: string;
  updated_at: string;
  pushed_at: string;
  default_branch?: string;
  language: string | null;
  stargazers_count: number;
  has_actions?: boolean;
  owner: {
    login: string;
    avatar_url: string;
    type?: string;
  };
  stats?: {
    successRate: number | null;
    failureRate: number | null;
    avgDuration: number | null;
    minDuration: number | null;
    maxDuration: number | null;
  };
  recent_runs?: GitHubWorkflowRun[];
}

export interface GitHubWorkflowRun {
  id: number;
  name?: string | null;
  head_branch: string | null;
  head_sha: string;
  status: string | null;
  conclusion: string | null;
  workflow_id: number;
  html_url: string;
  created_at: string;
  updated_at: string;
  run_started_at?: string;
  run_number: number;
  event: string;
  repository: {
    name: string;
    full_name: string;
  };
  head_commit: {
    message: string;
    author: {
      name: string;
      email: string;
    } | null;
  } | null;
  actor?: {
    login: string;
    avatar_url: string;
  } | null;
}

/** Per-repo result of POST /api/runs */
export type RepoRunsResult =
  | { status: "not_modified" }
  | { status: "ok"; etag?: string; runs: GitHubWorkflowRun[] }
  | { status: "error" };

export interface WorkflowStats {
  /** Of the last 24h's passed or failed runs; null when there are none */
  successRate: number | null;
  failedLast24h: number;
  runsLast24h: number;
  /** True when a repo had more runs in 24h than we load, so counts are low */
  isPartial: boolean;
  /** In seconds, over all loaded runs; null when none is usable */
  avgDuration: number | null;
}

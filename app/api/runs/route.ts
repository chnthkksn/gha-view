import { NextResponse } from "next/server";
import { getGitHubClientForRequest } from "@/lib/server/github-session";
import { rateLimitDelay } from "@/lib/github";
import { mapWithConcurrency } from "@/lib/utils/concurrency";
import type { RepoRunsResult } from "@/types/github";

const MAX_REPOS = 1000;
const CONCURRENCY = 10;
const FULL_NAME = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

/**
 * Recent runs for a list of repos, using conditional requests.
 *
 * Body: { repos: [{ full_name: "owner/name", etag?: string }] }
 * The client sends back the ETag it got last time; unchanged repos come
 * back as "not_modified" (GitHub 304s, which don't use rate limit).
 *
 * If GitHub reports a rate limit, the remaining repos are skipped and the
 * response says how many seconds to wait in `retryAfter`.
 */
export async function POST(request: Request) {
  try {
    const result = await getGitHubClientForRequest();
    if ("error" in result) return result.error;

    const body = await request.json().catch(() => null);
    const repos = Array.isArray(body?.repos) ? body.repos : null;
    if (
      !repos ||
      repos.length > MAX_REPOS ||
      !repos.every(
        (r: { full_name?: unknown; etag?: unknown }) =>
          typeof r?.full_name === "string" &&
          FULL_NAME.test(r.full_name) &&
          (r.etag === undefined || typeof r.etag === "string")
      )
    ) {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }

    let retryAfter: number | undefined;
    const entries = await mapWithConcurrency(
      repos as { full_name: string; etag?: string }[],
      CONCURRENCY,
      async ({ full_name, etag }): Promise<[string, RepoRunsResult]> => {
        if (retryAfter !== undefined) return [full_name, { status: "error" }];
        const [owner, name] = full_name.split("/");
        try {
          const res = await result.github.getRecentRuns(owner, name, etag);
          return [
            full_name,
            res.notModified
              ? { status: "not_modified" }
              : { status: "ok", etag: res.etag, runs: res.runs },
          ];
        } catch (error) {
          const delay = rateLimitDelay(error);
          if (delay !== null) retryAfter = Math.max(retryAfter ?? 0, delay);
          console.error(
            `Failed to fetch runs for ${full_name}:`,
            (error as Error)?.message
          );
          return [full_name, { status: "error" }];
        }
      }
    );

    return NextResponse.json({
      results: Object.fromEntries(entries),
      retryAfter,
    });
  } catch (error) {
    console.error("Error fetching workflow runs:", error);
    return NextResponse.json(
      { error: "Failed to fetch workflow runs" },
      { status: 500 }
    );
  }
}

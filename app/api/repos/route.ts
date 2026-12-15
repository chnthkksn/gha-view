import { NextResponse } from "next/server";
import { getGitHubClientForRequest } from "@/lib/server/github-session";

/**
 * Repo discovery: which repos have workflows. This is the expensive call
 * (paged GraphQL across the viewer and every org), so the client polls it
 * rarely; run polling goes through /api/runs.
 */
export async function GET() {
  try {
    const result = await getGitHubClientForRequest();
    if ("error" in result) return result.error;

    const repos = await result.github.getRepositoriesWithActions();
    return NextResponse.json({ repositories: repos });
  } catch (error) {
    console.error("Error fetching repositories:", error);
    return NextResponse.json(
      { error: "Failed to fetch repositories" },
      { status: 500 }
    );
  }
}

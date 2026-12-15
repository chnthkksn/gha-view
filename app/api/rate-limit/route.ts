import { NextResponse } from "next/server";
import { getGitHubClientForRequest } from "@/lib/server/github-session";

export async function GET() {
  try {
    const result = await getGitHubClientForRequest();
    if ("error" in result) return result.error;

    const rateLimit = await result.github.getRateLimit();
    return NextResponse.json(rateLimit);
  } catch (error) {
    console.error("Error checking rate limit:", error);
    return NextResponse.json(
      { error: "Failed to check rate limit" },
      { status: 500 }
    );
  }
}

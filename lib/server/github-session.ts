import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { ObjectId } from "mongodb";
import { auth, db } from "@/lib/auth";
import { createGitHubClient, type GitHubClient } from "@/lib/github";

/**
 * Resolve the signed-in user's GitHub client, or an error response to return.
 */
export async function getGitHubClientForRequest(): Promise<
  { github: GitHubClient; userId: string } | { error: NextResponse }
> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return {
      error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }

  const account = await db.collection("account").findOne({
    userId: new ObjectId(session.user.id),
    providerId: "github",
  });

  if (!account?.accessToken) {
    return {
      error: NextResponse.json(
        {
          error:
            "No GitHub access token found. Please sign out and sign in again.",
        },
        { status: 401 }
      ),
    };
  }

  return {
    github: createGitHubClient(account.accessToken as string),
    userId: session.user.id,
  };
}

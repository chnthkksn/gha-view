import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { MongoClient } from "mongodb";
import { twoFactor } from "better-auth/plugins";
import { passkey } from "@better-auth/passkey";

if (!process.env.MONGODB_URI) {
  throw new Error("MONGODB_URI is not defined in environment variables");
}

const client = new MongoClient(process.env.MONGODB_URI);
export const db = client.db("gh-action-web");

export const auth = betterAuth({
  database: mongodbAdapter(db),
  socialProviders: {
    github: {
      clientId: process.env.GITHUB_CLIENT_ID as string,
      clientSecret: process.env.GITHUB_CLIENT_SECRET as string,
      scope: ["repo", "workflow", "read:org", "read:user", "user:email"],
    },
  },
  user: {
    deleteUser: {
      enabled: true,
      // better-auth removes the user, sessions and GitHub account, not passkeys
      afterDelete: async (user) => {
        try {
          await deletePasskeys(user.id);
        } catch (error) {
          // The account is already gone, so don't report the deletion as failed
          console.error("Failed to delete passkeys of a deleted user:", error);
        }
      },
    },
  },
  plugins: [twoFactor(), passkey()],
  trustedOrigins: [
    process.env.BETTER_AUTH_URL ||
      process.env.NEXT_PUBLIC_APP_URL ||
      "http://localhost:3000",
  ],
});

async function deletePasskeys(userId: string): Promise<void> {
  const { adapter } = await auth.$context;
  await adapter.deleteMany({
    model: "passkey",
    where: [{ field: "userId", value: userId }],
  });
}

export type Session = typeof auth.$Infer.Session;

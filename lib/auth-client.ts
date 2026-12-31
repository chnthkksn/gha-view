import { useSyncExternalStore } from "react";
import { createAuthClient } from "better-auth/react";
import { twoFactorClient } from "better-auth/client/plugins";
import { passkeyClient } from "@better-auth/passkey/client";

export const authClient = createAuthClient({
  baseURL: process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
  plugins: [twoFactorClient(), passkeyClient()],
});

export const {
  signIn,
  signOut,
  updateUser,
  changePassword,
  linkSocial,
  listSessions,
  revokeSession,
  revokeOtherSessions,
  twoFactor,
  passkey,
  deleteUser,
} = authClient;

const subscribeNever = () => () => {};

/**
 * The current session, reported as pending until the caller has hydrated.
 *
 * The session store is shared, so it can already be filled by the time a
 * later part of the page hydrates. Rendering it then would not match the
 * server's HTML, which never has a session.
 */
export function useSession(): ReturnType<typeof authClient.useSession> {
  const session = authClient.useSession();
  const isHydrated = useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false
  );
  return isHydrated ? session : { ...session, data: null, isPending: true };
}

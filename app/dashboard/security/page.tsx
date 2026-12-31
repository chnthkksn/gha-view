"use client";

import { clearDashboardData } from "@/hooks/use-dashboard-cache";
import {
  useSession,
  listSessions,
  revokeSession,
  passkey,
  deleteUser,
} from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import {
  Github,
  Key,
  Laptop,
  Smartphone,
  LogOut,
  Trash2,
  Plus,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import {
  AccountPage,
  AccountPanel,
} from "@/components/dashboard/account-page";
import { ConfirmationDialog } from "@/components/dashboard/confirmation-dialog";
import { AddPasskeyDialog } from "@/components/dashboard/add-passkey-dialog";
import { toast } from "sonner";
import { UAParser } from "ua-parser-js";

interface SessionData {
  id: string;
  token: string;
  userAgent?: string | null;
  ipAddress?: string | null;
  expiresAt: Date;
}

interface PasskeyData {
  id: string;
  name?: string | null;
  createdAt: Date;
}

function getSessionTitle(uaString: string) {
  const parser = new UAParser(uaString);
  const browser = parser.getBrowser();
  const os = parser.getOS();
  return `${browser.name || "Unknown browser"} on ${os.name || "unknown system"}`;
}

function getDeviceIcon(uaString: string) {
  const device = new UAParser(uaString).getDevice();
  if (device.type === "mobile" || device.type === "tablet") {
    return <Smartphone className="h-4 w-4 shrink-0 text-muted-foreground" />;
  }
  return <Laptop className="h-4 w-4 shrink-0 text-muted-foreground" />;
}

/** The server wants a sign-in from the last day for sensitive actions. */
class SignInTooOldError extends Error {}

/** The auth client returns errors instead of throwing them. */
function unwrap<T>(result: {
  data: T | null;
  error: { message?: string; code?: string } | null;
}): T | null {
  const { data, error } = result;
  if (error?.code === "SESSION_NOT_FRESH" || error?.code === "SESSION_EXPIRED") {
    throw new SignInTooOldError(error.message);
  }
  if (error) throw new Error(error.message || "Request failed");
  return data;
}

export default function SecurityPage() {
  const { data: session } = useSession();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [isAddPasskeyOpen, setIsAddPasskeyOpen] = useState(false);
  const userId = session?.user.id;

  const sessions = useQuery({
    queryKey: ["auth-sessions", userId],
    queryFn: async () =>
      (unwrap(await listSessions()) as SessionData[] | null) ?? [],
    enabled: !!userId,
    retry: (count, error) =>
      !(error instanceof SignInTooOldError) && count < 2,
  });
  const passkeys = useQuery({
    queryKey: ["passkeys", userId],
    queryFn: async () =>
      (unwrap(await passkey.listUserPasskeys()) as PasskeyData[] | null) ?? [],
    enabled: !!userId,
  });

  const handleRevokeSession = async (token: string) => {
    try {
      unwrap(await revokeSession({ token }));
      await sessions.refetch();
      toast.success("Device signed out");
    } catch (error) {
      console.error("Failed to revoke session:", error);
      toast.error("Couldn't sign out that device. Please try again.");
    }
  };

  const handleCreatePasskey = async (name: string) => {
    try {
      unwrap(await passkey.addPasskey({ name }));
      await passkeys.refetch();
      toast.success("Passkey added");
    } catch (error) {
      console.error("Failed to add passkey:", error);
      toast.error(
        error instanceof SignInTooOldError
          ? "For your safety, sign out and back in, then add your passkey."
          : "Couldn't add the passkey. Please try again."
      );
    }
  };

  const handleDeletePasskey = async (id: string) => {
    try {
      unwrap(await passkey.deletePasskey({ id }));
      await passkeys.refetch();
      toast.success("Passkey deleted");
    } catch (error) {
      console.error("Failed to delete passkey:", error);
      toast.error("Couldn't delete the passkey. Please try again.");
    }
  };

  const handleDeleteAccount = async () => {
    try {
      unwrap(await deleteUser());
    } catch (error) {
      console.error("Failed to delete account:", error);
      toast.error(
        error instanceof SignInTooOldError
          ? "For your safety, sign out and back in, then delete your account."
          : "Couldn't delete your account. Please try again."
      );
      return;
    }
    await clearDashboardData(queryClient);
    router.push("/");
  };

  // This device first
  const currentId = session?.session.id;
  const sortedSessions = [...(sessions.data ?? [])].sort(
    (a, b) => Number(b.id === currentId) - Number(a.id === currentId)
  );

  return (
    <AccountPage
      title="Security"
      description="How you sign in, and where you're signed in."
    >
      <AccountPanel
        title="Ways to sign in"
        description="A passkey signs you in with your fingerprint, face or device PIN."
        action={
          <Button
            variant="outline"
            onClick={() => setIsAddPasskeyOpen(true)}
          >
            <Plus />
            Add passkey
          </Button>
        }
      >
        <ul className="divide-y divide-border border-t border-border">
          <Row
            icon={<Github className="h-4 w-4 shrink-0 text-muted-foreground" />}
            title="GitHub"
            detail="Connected"
          />
          <QueryRows query={passkeys} name="passkeys">
            {passkeys.data?.map((pk) => (
              <Row
                key={pk.id}
                icon={<Key className="h-4 w-4 shrink-0 text-muted-foreground" />}
                title={pk.name || "Passkey"}
                detail={
                  pk.createdAt
                    ? `Passkey, added ${formatDate(pk.createdAt)}`
                    : "Passkey"
                }
                action={
                  <ConfirmationDialog
                    trigger={
                      <Button variant="ghost" size="sm">
                        <Trash2 />
                        Delete
                      </Button>
                    }
                    title="Delete this passkey?"
                    description="You won't be able to sign in with it any more."
                    confirmLabel="Delete passkey"
                    variant="destructive"
                    onConfirm={() => handleDeletePasskey(pk.id)}
                  />
                }
              />
            ))}
          </QueryRows>
        </ul>
      </AccountPanel>

      <AccountPanel
        title="Signed-in devices"
        description="Sign out any device you don't recognize."
      >
        <ul className="divide-y divide-border border-t border-border">
          <QueryRows query={sessions} name="devices">
            {sortedSessions.map((s) => (
              <Row
                key={s.id}
                icon={getDeviceIcon(s.userAgent || "")}
                title={getSessionTitle(s.userAgent || "")}
                detail={`${s.ipAddress || "Unknown IP"}, expires ${formatDate(s.expiresAt)}`}
                action={
                  s.id === currentId ? (
                    <span className="shrink-0 text-sm text-primary">
                      This device
                    </span>
                  ) : (
                    <ConfirmationDialog
                      trigger={
                        <Button variant="ghost" size="sm">
                          <LogOut />
                          Sign out
                        </Button>
                      }
                      title="Sign out this device?"
                      description="It will need to sign in again to use GHA View."
                      confirmLabel="Sign out device"
                      variant="destructive"
                      onConfirm={() => handleRevokeSession(s.token)}
                    />
                  )
                }
              />
            ))}
          </QueryRows>
        </ul>
      </AccountPanel>

      <AccountPanel title="Delete account" className="lg:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-[15px] text-muted-foreground">
            Permanently removes your GHA View account. Your GitHub account and
            repositories aren&apos;t affected.
          </p>
          <ConfirmationDialog
            trigger={
              <Button
                variant="outline"
                className="text-destructive hover:text-destructive"
              >
                <Trash2 />
                Delete account
              </Button>
            }
            title="Delete your account?"
            description="This can't be undone. Your account, GitHub connection and passkeys will be removed, and every device signed out."
            confirmLabel="Delete account"
            variant="destructive"
            onConfirm={handleDeleteAccount}
          />
        </div>
      </AccountPanel>

      <AddPasskeyDialog
        open={isAddPasskeyOpen}
        onOpenChange={setIsAddPasskeyOpen}
        onAdd={handleCreatePasskey}
      />
    </AccountPage>
  );
}

function formatDate(date: Date | string): string {
  return new Date(date).toLocaleDateString(undefined, { dateStyle: "medium" });
}

function Row({
  icon,
  title,
  detail,
  action,
}: {
  icon: ReactNode;
  title: string;
  detail: string;
  action?: ReactNode;
}) {
  return (
    <li className="flex min-h-16 items-center gap-3 py-2.5">
      {icon}
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-medium">{title}</p>
        <p className="text-sm break-words text-muted-foreground">{detail}</p>
      </div>
      {action}
    </li>
  );
}

/** List rows with their loading and error states. */
function QueryRows({
  query,
  name,
  children,
}: {
  query: { isPending: boolean; error: Error | null; refetch: () => unknown };
  name: string;
  children: ReactNode;
}) {
  if (query.isPending) {
    return (
      <li className="flex min-h-16 items-center">
        <div className="h-4 w-1/2 animate-pulse rounded bg-muted" />
        <span className="sr-only">Loading your {name}</span>
      </li>
    );
  }
  if (query.error instanceof SignInTooOldError) {
    return (
      <li className="py-4 text-[15px] text-muted-foreground">
        For your safety, sign out and back in to see your {name}.
      </li>
    );
  }
  if (query.error) {
    return (
      <li className="flex min-h-16 items-center justify-between gap-3 text-[15px]">
        Couldn&apos;t load your {name}.
        <Button variant="outline" size="sm" onClick={() => query.refetch()}>
          Try again
        </Button>
      </li>
    );
  }
  return children;
}

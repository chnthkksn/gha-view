"use client";

import { useEffect, useId, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

/** Shared frame for the account pages: title, then panels in two columns. */
export function AccountPage({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  const { data: session, isPending } = useSession();
  const router = useRouter();
  const isSignedOut = !isPending && !session?.user;

  useEffect(() => {
    if (isSignedOut) router.push("/");
  }, [isSignedOut, router]);

  if (isSignedOut) return null;

  return (
    <main className="px-4 pt-6 pb-24 md:px-6 md:pb-6">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-1 mb-6 text-[15px] text-muted-foreground">
        {description}
      </p>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {session?.user ? (
          children
        ) : (
          <>
            <div className="panel h-64 animate-pulse" />
            <div className="panel h-64 animate-pulse" />
          </>
        )}
      </div>
    </main>
  );
}

export function AccountPanel({
  title,
  description,
  action,
  className,
  children,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className={cn("panel", className)}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 id={titleId} className="text-lg font-semibold">
            {title}
          </h2>
          {description && (
            <p className="mt-0.5 text-sm text-muted-foreground">
              {description}
            </p>
          )}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

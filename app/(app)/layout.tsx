import type { ReactNode } from "react";
import Link from "next/link";
import { isHostedMode } from "@/lib/env";
import { getWebUser } from "@/auth/web-auth";

export default async function AppLayout({ children }: { children: ReactNode }) {
  // Hosted: require a WorkOS session (redirects to AuthKit if absent).
  // Self: the operator's private single-user dashboard — no login.
  await getWebUser({ ensureSignedIn: isHostedMode() });

  return (
    <div className="flex min-h-full flex-1 flex-col bg-zinc-50 dark:bg-zinc-950">
      <header className="sticky top-0 z-10 border-b border-border/60 bg-background/80 backdrop-blur">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between px-6 py-4">
          <Link href="/connect" className="flex items-baseline gap-2.5">
            <span className="text-lg font-semibold tracking-tight">Liaison</span>
            <span className="hidden text-xs text-muted-foreground sm:inline">
              Your line to LinkedIn
            </span>
          </Link>
          <nav aria-label="Primary" className="flex items-center gap-1 text-sm">
            <Link
              href="/connect"
              className="rounded-full px-3 py-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              Connect
            </Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">{children}</main>
    </div>
  );
}

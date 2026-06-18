/**
 * Web-app authentication (server-only), mode-aware.
 *
 *  - self mode   → the web app is the operator's private single-user dashboard;
 *    no login. Resolves the single "self" user.
 *  - hosted mode → WorkOS AuthKit session. The WorkOS user id (`sub`) is the
 *    same identity the MCP uses, so web and Claude act as one user.
 */
import { isSelfMode } from "@/lib/env";
import { ensureUser } from "@/services/users";
import { SELF_AUTH_PROVIDER_ID, type CallerIdentity } from "@/auth/mcp-auth";
import type { User } from "@/db/schema";

export interface WebAuthOptions {
  ensureSignedIn?: boolean;
}

/** Resolve the current Liaison user. In hosted mode, optionally force sign-in. */
export async function getWebUser(opts: WebAuthOptions = {}): Promise<User | null> {
  if (isSelfMode()) {
    return ensureUser(SELF_AUTH_PROVIDER_ID);
  }
  const { withAuth } = await import("@workos-inc/authkit-nextjs");
  const { user } = await withAuth(
    opts.ensureSignedIn ? { ensureSignedIn: true } : {},
  );
  if (!user) return null;
  return ensureUser(user.id, { email: user.email });
}

/** The caller identity for the current web user (mirrors the MCP CallerIdentity). */
export async function getWebCaller(opts: WebAuthOptions = {}): Promise<{
  user: User;
  caller: CallerIdentity;
} | null> {
  const user = await getWebUser(opts);
  if (!user) return null;
  return {
    user,
    caller: {
      authProviderId: user.authProviderId,
      mode: isSelfMode() ? "self" : "hosted",
    },
  };
}

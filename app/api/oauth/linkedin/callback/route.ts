/**
 * LinkedIn OAuth callback. Validates state, exchanges the code for a token,
 * reads the member's `sub` via userinfo, and stores the connection (encrypted
 * token + person URN only). Always redirects back to /connect with a status.
 */
import { NextResponse } from "next/server";
import { consumeOAuthState, exchangeCodeForToken } from "@/auth/linkedin-oauth";
import { upsertLinkedInAccount } from "@/services/accounts";
import { fetchUserInfo, personUrnFromSub } from "@/linkedin/userinfo";
import { getWebUser } from "@/auth/web-auth";
import { getEnv, isHostedMode } from "@/lib/env";
import { loggerFor } from "@/lib/logger";

const log = loggerFor("linkedin-oauth-callback");

export async function GET(req: Request): Promise<Response> {
  const appUrl = getEnv().NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  const connect = (params: string) => NextResponse.redirect(`${appUrl}/connect?${params}`);

  const url = new URL(req.url);
  const providerError = url.searchParams.get("error");
  if (providerError) {
    const raw = url.searchParams.get("error_description") ?? providerError;
    const safe = raw.replace(/[^\w .-]/g, "").slice(0, 120); // untrusted: strip to a safe charset
    return connect(`linkedin_error=${encodeURIComponent(safe)}`);
  }

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state) {
    return connect("linkedin_error=missing_code_or_state");
  }

  const payload = await consumeOAuthState(state);
  if (!payload) {
    return connect("linkedin_error=invalid_or_expired_state");
  }

  // Defense-in-depth: in hosted mode the caller must be the same signed-in user
  // who started the flow (self mode is single-user — no session to compare).
  if (isHostedMode()) {
    const sessionUser = await getWebUser();
    if (!sessionUser || sessionUser.id !== payload.userId) {
      return connect("linkedin_error=session_mismatch");
    }
  }

  try {
    const env = getEnv();
    const token = await exchangeCodeForToken(code);
    const info = await fetchUserInfo(token.access_token);
    await upsertLinkedInAccount({
      userId: payload.userId,
      personUrn: personUrnFromSub(info.sub),
      scopes: token.scope ?? env.LINKEDIN_SCOPES,
      accessToken: token.access_token,
      refreshToken: token.refresh_token,
      expiresAt: new Date(Date.now() + token.expires_in * 1000),
    });
    return connect("linkedin=connected");
  } catch (err) {
    log.error(
      { reason: err instanceof Error ? err.message : "unknown" },
      "LinkedIn connection failed",
    );
    return connect("linkedin_error=connection_failed");
  }
}

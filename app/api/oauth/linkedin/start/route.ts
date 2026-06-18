/**
 * Begin LinkedIn 3-legged OAuth. Resolves the current Liaison user, mints a
 * single-use CSRF state bound to them, and redirects to LinkedIn's consent page.
 */
import { NextResponse } from "next/server";
import { getWebUser } from "@/auth/web-auth";
import { isHostedMode } from "@/lib/env";
import { buildAuthorizationUrl, createOAuthState } from "@/auth/linkedin-oauth";
import { loggerFor } from "@/lib/logger";

const log = loggerFor("linkedin-oauth-start");

export async function GET(): Promise<Response> {
  try {
    const user = await getWebUser({ ensureSignedIn: isHostedMode() });
    if (!user) {
      return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    }
    const state = await createOAuthState({ userId: user.id });
    return NextResponse.redirect(buildAuthorizationUrl(state));
  } catch (err) {
    log.error(
      { reason: err instanceof Error ? err.message : "unknown" },
      "Failed to start LinkedIn OAuth",
    );
    return NextResponse.json(
      { error: "Could not start LinkedIn connection. Check server configuration." },
      { status: 500 },
    );
  }
}

/**
 * LinkedIn 3-legged OAuth (Tier A / Consumer), brokered server-side.
 *
 * Authorize: GET https://www.linkedin.com/oauth/v2/authorization
 * Token:     POST https://www.linkedin.com/oauth/v2/accessToken (form-encoded)
 *
 * Reality: standard Consumer apps receive ~60-day access tokens and NO refresh
 * token. We design for re-auth on expiry, not silent refresh. CSRF `state` is
 * stored in Redis (10-min TTL) and consumed once on callback.
 * Doc: https://learn.microsoft.com/en-us/linkedin/shared/authentication/authorization-code-flow
 */
import { randomBytes } from "node:crypto";
import { requireLinkedInConfig } from "@/lib/env";
import { getRedis } from "@/store/redis";

const AUTHORIZE_URL = "https://www.linkedin.com/oauth/v2/authorization";
const TOKEN_URL = "https://www.linkedin.com/oauth/v2/accessToken";
const STATE_TTL_SECONDS = 600;
const STATE_PREFIX = "oauth:linkedin:state:";

export interface LinkedInTokenResponse {
  access_token: string;
  expires_in: number; // seconds (~5184000 = 60 days for Consumer apps)
  scope?: string;
  refresh_token?: string; // partner-only (Programmatic Refresh Tokens)
  refresh_token_expires_in?: number;
}

export interface OAuthStatePayload {
  userId: string;
}

/** Mint a single-use CSRF state token bound to the connecting user. */
export async function createOAuthState(payload: OAuthStatePayload): Promise<string> {
  const nonce = randomBytes(24).toString("base64url");
  await getRedis().set(STATE_PREFIX + nonce, payload, { ex: STATE_TTL_SECONDS });
  return nonce;
}

/** Validate + consume a state token. Returns null if missing/expired/already used. */
export async function consumeOAuthState(
  nonce: string,
): Promise<OAuthStatePayload | null> {
  if (!nonce) return null;
  // Atomic read-and-delete so a state nonce can never be consumed twice.
  const payload = await getRedis().getdel<OAuthStatePayload>(STATE_PREFIX + nonce);
  return payload ?? null;
}

export function buildAuthorizationUrl(state: string): string {
  const cfg = requireLinkedInConfig();
  const url = new URL(AUTHORIZE_URL);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", cfg.clientId);
  url.searchParams.set("redirect_uri", cfg.redirectUri);
  url.searchParams.set("state", state);
  url.searchParams.set("scope", cfg.scopes);
  return url.toString();
}

export async function exchangeCodeForToken(code: string): Promise<LinkedInTokenResponse> {
  const cfg = requireLinkedInConfig();
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    redirect_uri: cfg.redirectUri,
  });
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`LinkedIn token exchange failed (${res.status}): ${describeTokenError(text)}`);
  }
  try {
    return JSON.parse(text) as LinkedInTokenResponse;
  } catch {
    throw new Error("LinkedIn returned a non-JSON token response");
  }
}

/** Extract the non-sensitive OAuth error fields for logging/messaging. */
function describeTokenError(bodyText: string): string {
  try {
    const parsed = JSON.parse(bodyText) as { error?: string; error_description?: string };
    return [parsed.error, parsed.error_description].filter(Boolean).join(" — ") || "unknown error";
  } catch {
    return "unexpected response";
  }
}

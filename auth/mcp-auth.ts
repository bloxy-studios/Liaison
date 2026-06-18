/**
 * MCP authentication — the bearer-verification strategy passed to
 * mcp-handler's `withMcpAuth(..., { required: true })`. The MCP is NEVER
 * authless: every request must carry a valid bearer.
 *
 *  - self mode   → constant-time compare against SELF_MCP_TOKEN (single user).
 *  - hosted mode → verify the WorkOS-issued OAuth 2.1 access token (JWT) against
 *    AuthKit's JWKS, checking issuer + audience (the MCP resource URL). The
 *    WorkOS `sub` is the stable user id, identical to the web-login identity.
 *
 * Per-user isolation: the resolved identity is carried in AuthInfo.extra and
 * read inside tools via `getCallerIdentity(extra.authInfo)`.
 */
import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import {
  isSelfMode,
  requireSelfMcpToken,
  requireWorkOSVerifyConfig,
} from "@/lib/env";
import { loggerFor } from "@/lib/logger";

const log = loggerFor("mcp-auth");

export const SELF_AUTH_PROVIDER_ID = "self";

export interface CallerIdentity {
  authProviderId: string;
  mode: "self" | "hosted";
}

// HMAC both inputs to fixed-length digests before comparing, so neither the
// comparison time nor an early length-mismatch return leaks the token length.
const COMPARE_KEY = Buffer.alloc(32, 0);
function constantTimeEqual(a: string, b: string): boolean {
  const ha = createHmac("sha256", COMPARE_KEY).update(a).digest();
  const hb = createHmac("sha256", COMPARE_KEY).update(b).digest();
  return timingSafeEqual(ha, hb);
}

// Never carry the raw bearer in AuthInfo.token (the SDK exposes it to every tool
// via extra.authInfo). Store a non-reversible reference instead — defends against
// a future tool accidentally forwarding the Claude bearer (confused deputy).
function tokenRef(bearer: string): string {
  return createHash("sha256").update(bearer).digest("hex");
}

// Cache the JWKS set at module scope (handles key rotation; avoids hammering JWKS).
let jwksCache: ReturnType<typeof createRemoteJWKSet> | null = null;
let jwksDomain: string | null = null;
function getJwks(authkitDomain: string) {
  if (jwksCache && jwksDomain === authkitDomain) return jwksCache;
  jwksCache = createRemoteJWKSet(new URL(`${authkitDomain}/oauth2/jwks`));
  jwksDomain = authkitDomain;
  return jwksCache;
}

/**
 * verifyToken for withMcpAuth. Returns AuthInfo on success, or undefined to
 * reject (mcp-handler responds 401 with a WWW-Authenticate challenge).
 */
export async function verifyMcpToken(
  _req: Request,
  bearerToken?: string,
): Promise<AuthInfo | undefined> {
  if (!bearerToken) return undefined;

  if (isSelfMode()) {
    const expected = requireSelfMcpToken();
    if (!constantTimeEqual(bearerToken, expected)) return undefined;
    return {
      token: tokenRef(bearerToken),
      clientId: "self",
      scopes: ["mcp"],
      extra: { authProviderId: SELF_AUTH_PROVIDER_ID, mode: "self" },
    };
  }

  const { authkitDomain, resourceUrl } = requireWorkOSVerifyConfig();
  try {
    const { payload } = await jwtVerify(bearerToken, getJwks(authkitDomain), {
      issuer: authkitDomain,
      audience: resourceUrl,
      algorithms: ["RS256"], // WorkOS AuthKit signs with RS256; pin it (no alg confusion).
    });
    if (typeof payload.sub !== "string") return undefined;
    const scopes =
      typeof payload.scope === "string"
        ? payload.scope.split(" ").filter(Boolean)
        : [];
    return {
      token: tokenRef(bearerToken),
      clientId: typeof payload.client_id === "string" ? payload.client_id : "workos",
      scopes,
      expiresAt: typeof payload.exp === "number" ? payload.exp : undefined,
      extra: { authProviderId: payload.sub, mode: "hosted" },
    };
  } catch (err) {
    log.warn(
      { reason: err instanceof Error ? err.message : "unknown" },
      "MCP token verification failed",
    );
    return undefined;
  }
}

/** Read the authenticated caller inside a tool handler (from extra.authInfo). */
export function getCallerIdentity(authInfo: AuthInfo | undefined): CallerIdentity {
  const authProviderId = authInfo?.extra?.authProviderId;
  const mode = authInfo?.extra?.mode;
  if (typeof authProviderId !== "string" || (mode !== "self" && mode !== "hosted")) {
    throw new Error("Unauthenticated: missing caller identity");
  }
  return { authProviderId, mode };
}

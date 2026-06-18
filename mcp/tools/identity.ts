/**
 * Tier A identity & status tools — thin wrappers over services/identity.
 *  - ping              : connection health (no LinkedIn call)
 *  - check_auth_status : "am I connected?" — scopes, tier, expiry, budget
 *  - get_my_profile    : live OpenID userinfo (fetch-and-return)
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { getCallerIdentity } from "@/auth/mcp-auth";
import {
  getAuthStatus,
  getMyProfile,
  type AuthStatus,
  type MyProfile,
} from "@/services/identity";
import { textResult, errorResult, toErrorMessage } from "@/mcp/result";
import { loggerFor } from "@/lib/logger";

const log = loggerFor("mcp:identity");

export function registerIdentityTools(server: McpServer): void {
  server.registerTool(
    "ping",
    {
      title: "Ping",
      description:
        "Health check. Returns 'pong' and the server time to verify the MCP connection — does not touch LinkedIn.",
      inputSchema: {},
    },
    async (_args, extra) => {
      const mode = extra.authInfo?.extra?.mode;
      const modeStr = typeof mode === "string" ? mode : "authenticated";
      return textResult(`pong @ ${new Date().toISOString()} (mode: ${modeStr})`);
    },
  );

  server.registerTool(
    "check_auth_status",
    {
      title: "Check auth status",
      description:
        "Report whether LinkedIn is connected for the authenticated user, plus granted scopes, account tier, token expiry, and Liaison's request budget. The “am I connected?” tool.",
      inputSchema: {},
    },
    async (_args, extra) => {
      try {
        const caller = getCallerIdentity(extra.authInfo);
        const status = await getAuthStatus(caller);
        return textResult(formatAuthStatus(status), status);
      } catch (err) {
        log.error({ reason: toErrorMessage(err) }, "check_auth_status failed");
        return errorResult(toErrorMessage(err));
      }
    },
  );

  server.registerTool(
    "get_my_profile",
    {
      title: "Get my profile",
      description:
        "Fetch the authenticated member's LinkedIn profile from the OpenID userinfo endpoint (name, picture, locale, and email when available). Fetched live; never stored beyond the person URN.",
      inputSchema: {},
    },
    async (_args, extra) => {
      try {
        const caller = getCallerIdentity(extra.authInfo);
        const profile = await getMyProfile(caller);
        return textResult(formatProfile(profile), profile);
      } catch (err) {
        return errorResult(toErrorMessage(err));
      }
    },
  );
}

function formatAuthStatus(s: AuthStatus): string {
  const lines = [
    `Deployment mode: ${s.deploymentMode}`,
    `LinkedIn connected: ${s.connectedToLinkedIn ? "yes" : "no"}`,
  ];
  if (s.connectedToLinkedIn) {
    lines.push(`Tier: ${s.tier ?? "member"}`);
    lines.push(`Scopes: ${s.scopes.join(", ") || "(none)"}`);
    lines.push(
      `Token expires: ${s.tokenExpiresAt ?? "unknown"}${s.tokenExpired ? " (EXPIRED — reconnect)" : ""}`,
    );
    if (s.personUrn) lines.push(`Person URN: ${s.personUrn}`);
  } else {
    lines.push(`Connect LinkedIn at: ${s.connectUrl}`);
  }
  if (s.quota) {
    lines.push(
      `Request budget today: ${s.quota.used}/${s.quota.limit} (resets ${s.quota.resetsAt})`,
    );
  }
  lines.push("", ...s.notes.map((n) => `Note: ${n}`));
  return lines.join("\n");
}

function formatProfile(p: MyProfile): string {
  const displayName =
    p.name || `${p.givenName ?? ""} ${p.familyName ?? ""}`.trim() || "(unknown)";
  const lines = [`Name: ${displayName}`, `Person URN: ${p.personUrn}`];
  if (p.email) lines.push(`Email: ${p.email}${p.emailVerified ? " (verified)" : ""}`);
  if (p.locale) lines.push(`Locale: ${p.locale}`);
  if (p.picture) lines.push(`Picture: ${p.picture}`);
  return lines.join("\n");
}

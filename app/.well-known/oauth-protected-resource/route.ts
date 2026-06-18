/**
 * OAuth 2.0 Protected Resource Metadata (RFC 9728) for the MCP server.
 *
 * MCP clients (Claude) read this after a 401 to discover the Authorization
 * Server. We are the resource server only; WorkOS AuthKit is the AS. The
 * `resource` is the canonical MCP URL (e.g. https://host/api/mcp) and
 * `authorization_servers` points at the AuthKit issuer.
 *
 * Doc: https://modelcontextprotocol.io/specification/2025-06-18/basic/authorization
 */
import {
  protectedResourceHandler,
  metadataCorsOptionsRequestHandler,
} from "mcp-handler";
import { getEnv, getMcpResourceUrl, isSelfMode } from "@/lib/env";

export function GET(req: Request): Response {
  if (isSelfMode()) {
    // self mode authenticates the MCP with a static bearer, not OAuth discovery —
    // there is no authorization server to advertise.
    return new Response(null, { status: 404 });
  }
  const env = getEnv();
  const authServerUrls = env.WORKOS_AUTHKIT_DOMAIN
    ? [env.WORKOS_AUTHKIT_DOMAIN.replace(/\/$/, "")]
    : [];
  return protectedResourceHandler({
    authServerUrls,
    resourceUrl: getMcpResourceUrl(),
  })(req);
}

export const OPTIONS = metadataCorsOptionsRequestHandler();

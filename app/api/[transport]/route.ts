/**
 * MCP endpoint (mcp-handler) → served at /api/mcp via basePath "/api".
 * Transport: Streamable HTTP. Auth: withMcpAuth({ required: true }) so the MCP
 * is never authless. Both deployment modes verify the bearer in verifyMcpToken.
 */
import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { registerAll, SERVER_INFO } from "@/mcp/server";
import { verifyMcpToken } from "@/auth/mcp-auth";

export const maxDuration = 60;

const baseHandler = createMcpHandler(
  (server) => {
    registerAll(server);
  },
  { serverInfo: SERVER_INFO },
  {
    basePath: "/api",
    maxDuration: 60,
    verboseLogs: process.env.NODE_ENV !== "production",
  },
);

const handler = withMcpAuth(baseHandler, verifyMcpToken, { required: true });

export { handler as GET, handler as POST };

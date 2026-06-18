/**
 * Builds the Liaison MCP server: registers all tools, prompts, and resources.
 * Tools are thin wrappers over the shared services/ layer.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerIdentityTools } from "./tools/identity";

export const SERVER_INFO = { name: "liaison", version: "0.1.0" } as const;

export function registerAll(server: McpServer): void {
  registerIdentityTools(server);
  // M2+: posts, media, engagement, drafts, scheduling, authoring, org, enrichment.
}

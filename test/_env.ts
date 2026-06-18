/**
 * Shared test env. Imported first in test files that touch getEnv(). Uses ??=
 * so real environment values (if present) win. Values are non-secret test stubs.
 */
process.env.DEPLOYMENT_MODE ??= "self";
process.env.SELF_MCP_TOKEN ??= "test-self-mcp-token-0123456789";
process.env.TOKEN_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");
process.env.NEXT_PUBLIC_APP_URL ??= "http://localhost:3000";
process.env.MCP_BASE_URL ??= "http://localhost:3000";

export {};

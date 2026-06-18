/**
 * Helpers for building MCP tool results (CallToolResult).
 *
 * Tool-level failures return `{ isError: true }` with a human-readable message
 * so the model SEES the error (e.g. "Connect your LinkedIn…"), rather than
 * throwing, which would surface as an opaque protocol error.
 */
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

export function textResult(
  text: string,
  structuredContent?: object,
): CallToolResult {
  return structuredContent
    ? {
        content: [{ type: "text", text }],
        // The single, centralized conversion: any object → the SDK's
        // Record<string, unknown> structuredContent shape (no `as unknown` casts).
        structuredContent: structuredContent as Record<string, unknown>,
      }
    : { content: [{ type: "text", text }] };
}

export function errorResult(message: string): CallToolResult {
  return { content: [{ type: "text", text: message }], isError: true };
}

export function toErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

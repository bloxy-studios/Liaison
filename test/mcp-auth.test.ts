import "./_env";
import { describe, test, expect } from "bun:test";
import {
  verifyMcpToken,
  getCallerIdentity,
  SELF_AUTH_PROVIDER_ID,
} from "@/auth/mcp-auth";

const req = () => new Request("http://localhost/api/mcp");

describe("verifyMcpToken (self mode)", () => {
  test("accepts the correct SELF_MCP_TOKEN", async () => {
    const info = await verifyMcpToken(req(), "test-self-mcp-token-0123456789");
    expect(info?.extra?.authProviderId).toBe(SELF_AUTH_PROVIDER_ID);
    expect(info?.extra?.mode).toBe("self");
  });

  test("rejects a wrong token", async () => {
    expect(await verifyMcpToken(req(), "nope")).toBeUndefined();
  });

  test("rejects a missing token (never authless)", async () => {
    expect(await verifyMcpToken(req(), undefined)).toBeUndefined();
  });
});

describe("getCallerIdentity", () => {
  test("extracts identity from AuthInfo.extra", () => {
    const caller = getCallerIdentity({
      token: "t",
      clientId: "self",
      scopes: ["mcp"],
      extra: { authProviderId: "self", mode: "self" },
    });
    expect(caller).toEqual({ authProviderId: "self", mode: "self" });
  });

  test("throws when identity is absent", () => {
    expect(() => getCallerIdentity(undefined)).toThrow();
    expect(() =>
      getCallerIdentity({ token: "t", clientId: "x", scopes: [] }),
    ).toThrow();
  });
});

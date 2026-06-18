/**
 * Validated environment configuration (server-only).
 *
 * Most variables are optional in the schema so `next build` and partial local
 * setups never crash at import time. Capability guards below enforce the exact
 * vars a given code path needs, with precise, non-leaking errors.
 *
 * Never import this module into a Client Component — it reads server secrets.
 */
import { z } from "zod";

export const DEPLOYMENT_MODES = ["self", "hosted"] as const;
export const AUTH_PROVIDERS = ["workos", "stytch", "clerk", "self"] as const;

const EnvSchema = z.object({
  // Deployment mode -------------------------------------------------
  DEPLOYMENT_MODE: z.enum(DEPLOYMENT_MODES).default("self"),
  SELF_MCP_TOKEN: z.string().min(1).optional(),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  MCP_BASE_URL: z.string().url().default("http://localhost:3000"),
  // Canonical OAuth resource identifier (RFC 8707). Defaults to `${MCP_BASE_URL}/api/mcp`.
  MCP_RESOURCE_URL: z.string().url().optional(),

  // LinkedIn OAuth --------------------------------------------------
  LINKEDIN_CLIENT_ID: z.string().optional(),
  LINKEDIN_CLIENT_SECRET: z.string().optional(),
  LINKEDIN_REDIRECT_URI: z.string().url().optional(),
  // YYYYMM; LinkedIn rolls this monthly and sunsets after ~1 year. 202506 is sunset.
  LINKEDIN_API_VERSION: z
    .string()
    .regex(/^\d{6}$/, "LINKEDIN_API_VERSION must be YYYYMM")
    .default("202606"),
  LINKEDIN_SCOPES: z.string().default("openid profile email w_member_social"),
  LINKEDIN_ORG_SCOPES: z.string().optional(),

  // MCP authorization layer (also powers web login) -----------------
  AUTH_PROVIDER: z.enum(AUTH_PROVIDERS).default("workos"),
  WORKOS_API_KEY: z.string().optional(),
  WORKOS_CLIENT_ID: z.string().optional(),
  WORKOS_COOKIE_PASSWORD: z.string().min(32).optional(),
  NEXT_PUBLIC_WORKOS_REDIRECT_URI: z.string().url().optional(),
  // AuthKit issuer + JWKS base, e.g. https://your-slug.authkit.app
  WORKOS_AUTHKIT_DOMAIN: z.string().url().optional(),

  // Crypto + storage ------------------------------------------------
  TOKEN_ENCRYPTION_KEY: z.string().optional(), // 32-byte base64
  DATABASE_URL: z.string().optional(),
  // Upstash injects UPSTASH_*; Vercel KV / Marketplace may inject KV_*. Either works.
  UPSTASH_REDIS_REST_URL: z.string().optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().optional(),
  KV_REST_API_URL: z.string().optional(),
  KV_REST_API_TOKEN: z.string().optional(),

  // Cron ------------------------------------------------------------
  CRON_SECRET: z.string().optional(),

  // Enrichment (Tier C — unset = disabled) --------------------------
  ENRICHMENT_PROVIDER: z.string().optional(),
  ENRICHMENT_API_KEY: z.string().optional(),

  // Ops -------------------------------------------------------------
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),
  SENTRY_DSN: z.string().optional(),
  ALLOWED_ORIGINS: z
    .string()
    .default("https://claude.ai,https://claude.com,http://localhost:3000"),
});

export type Env = z.infer<typeof EnvSchema>;

let cached: Env | null = null;

/** Parse + validate process.env once, lazily. Throws with field-level detail (never values). */
export function getEnv(): Env {
  if (cached) return cached;
  // Treat blank env vars as absent. Copying .env.example leaves keys like
  // `MCP_RESOURCE_URL=` as "" — which is present (so `.optional()` won't skip it)
  // but invalid for `.url()`. Coercing "" → undefined lets defaults/optionals apply.
  const raw: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(process.env)) {
    raw[key] = value === "" ? undefined : value;
  }
  const parsed = EnvSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  cached = parsed.data;
  return cached;
}

// ── Mode helpers ──────────────────────────────────────────────────
export function isSelfMode(): boolean {
  return getEnv().DEPLOYMENT_MODE === "self";
}
export function isHostedMode(): boolean {
  return getEnv().DEPLOYMENT_MODE === "hosted";
}

/** Canonical MCP resource identifier used as the OAuth audience + PRM `resource`. */
export function getMcpResourceUrl(): string {
  const e = getEnv();
  return e.MCP_RESOURCE_URL ?? `${e.MCP_BASE_URL.replace(/\/$/, "")}/api/mcp`;
}

export function getAllowedOrigins(): string[] {
  return getEnv()
    .ALLOWED_ORIGINS.split(",")
    .map((o) => o.trim())
    .filter(Boolean);
}

// ── Capability guards (precise errors only when a feature is actually used) ──
export function requireSelfMcpToken(): string {
  const t = getEnv().SELF_MCP_TOKEN;
  if (!t) {
    throw new Error("SELF_MCP_TOKEN is required when DEPLOYMENT_MODE=self");
  }
  return t;
}

export interface LinkedInConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  apiVersion: string;
  scopes: string;
}

export function requireLinkedInConfig(): LinkedInConfig {
  const e = getEnv();
  const missing = [
    !e.LINKEDIN_CLIENT_ID && "LINKEDIN_CLIENT_ID",
    !e.LINKEDIN_CLIENT_SECRET && "LINKEDIN_CLIENT_SECRET",
    !e.LINKEDIN_REDIRECT_URI && "LINKEDIN_REDIRECT_URI",
  ].filter(Boolean);
  if (missing.length) {
    throw new Error(`LinkedIn OAuth not configured. Missing: ${missing.join(", ")}`);
  }
  return {
    clientId: e.LINKEDIN_CLIENT_ID!,
    clientSecret: e.LINKEDIN_CLIENT_SECRET!,
    redirectUri: e.LINKEDIN_REDIRECT_URI!,
    apiVersion: e.LINKEDIN_API_VERSION,
    scopes: e.LINKEDIN_SCOPES,
  };
}

export interface WorkOSVerifyConfig {
  authkitDomain: string;
  resourceUrl: string;
}

/** Config needed to verify a WorkOS-issued MCP access token (hosted mode). */
export function requireWorkOSVerifyConfig(): WorkOSVerifyConfig {
  const e = getEnv();
  if (!e.WORKOS_AUTHKIT_DOMAIN) {
    throw new Error("WORKOS_AUTHKIT_DOMAIN is required for hosted MCP auth");
  }
  return {
    authkitDomain: e.WORKOS_AUTHKIT_DOMAIN.replace(/\/$/, ""),
    resourceUrl: getMcpResourceUrl(),
  };
}

const TOKEN_KEY_BYTES = 32;

/** Decode + validate the AES-256-GCM key (32 bytes). Never logs the key. */
export function getTokenEncryptionKey(): Buffer {
  const raw = getEnv().TOKEN_ENCRYPTION_KEY;
  if (!raw) {
    throw new Error("TOKEN_ENCRYPTION_KEY is not set (need 32-byte base64)");
  }
  const key = Buffer.from(raw, "base64");
  if (key.length !== TOKEN_KEY_BYTES) {
    throw new Error(
      `TOKEN_ENCRYPTION_KEY must decode to ${TOKEN_KEY_BYTES} bytes, got ${key.length}`,
    );
  }
  return key;
}

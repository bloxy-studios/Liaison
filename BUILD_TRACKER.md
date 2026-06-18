# Build Tracker — Liaison

Living status doc. Update as features land. Source spec: `BUILD_PROMPT.md`; rules: `CLAUDE.md`.

## Milestones

| # | Milestone | Status |
|---|-----------|--------|
| M0 | Scaffold (Next 16 + Bun + mcp-handler) | ✅ done (human) — MCP `ping` baseline re-established in M1 |
| M1 | Auth + modes | 🟡 **built; self-mode verified end-to-end. Hosted + LinkedIn + DB need live creds to verify.** |
| M2 | Publishing core | ⬜ not started |
| M3 | Media | ⬜ |
| M4 | Engagement + authoring assists | ⬜ |
| M5 | Content workflow + cron + first-party analytics | ⬜ |
| M6 | Tier B/C + trust + docs/CI | ⬜ |

## Decisions (M1)

- **Auth provider:** WorkOS AuthKit as the OAuth 2.1 AS (hosted). We are the resource server only — publish PRM + verify JWTs with `jose`; never mint tokens.
- **Build order:** self mode first (static `SELF_MCP_TOKEN`), hosted layered behind the same `auth/mcp-auth.ts` interface.
- **Transport:** Streamable HTTP at `/api/mcp` (`createMcpHandler` `basePath:'/api'`). SSE/Redis not used for transport.
- **`withMcpAuth({ required: true })`** — the MCP is never authless. `verifyMcpToken` branches on `DEPLOYMENT_MODE`.
- **DB driver:** `drizzle-orm/neon-http` (stateless, no transactions) for M1. `neon-serverless` (Pool) reserved for the M5 cron publish claim.
- **Schema:** full 9-table schema generated in the first migration (`db/migrations/0000_right_sleeper.sql`), even though M1 only wires `users` / `linkedin_accounts` / `audit_log`.
- **Tokens:** AES-256-GCM (`node:crypto`), layout `base64(iv12‖tag16‖ct)`.
- **LinkedIn reality:** Consumer apps get ~60-day tokens and **no refresh token** → `check_auth_status` reports expiry; reconnect on expiry (no fake refresh). Only the person URN is persisted.
- **Logger:** swapped pino → a tiny dependency-free **structured JSON logger** (`lib/logger.ts`, pino-compatible surface) because pino's dynamic transport workers don't bundle under Turbopack/Next 16 on Bun. pino stays in the lockfile (pinned), just unused. Revisit if logging moves to a non-bundled context.
- **Next 16 specifics:** middleware → `proxy.ts` (conditional: WorkOS only in hosted, pass-through in self); `searchParams` is async (awaited in `/connect`).
- **`.env.example`:** bumped `LINKEDIN_API_VERSION` 202506 → 202606 (202506 sunset); added `WORKOS_COOKIE_PASSWORD`, `WORKOS_AUTHKIT_DOMAIN`, `NEXT_PUBLIC_WORKOS_REDIRECT_URI`, `MCP_RESOURCE_URL`, Upstash `UPSTASH_*` alternatives.

## Per-feature status (M1)

| Feature | Files | Status |
|---|---|---|
| Validated env + capability guards | `lib/env.ts` | ✅ |
| Structured logger + redaction | `lib/logger.ts` | ✅ |
| AES-256-GCM token crypto | `auth/tokens.ts` | ✅ + unit-tested |
| Drizzle schema (9 tables) + client + config + migration | `db/schema.ts`, `db/index.ts`, `drizzle.config.ts`, `db/migrations/` | ✅ generated (apply with real DB) |
| Upstash Redis + quota | `store/redis.ts`, `store/quota.ts` | ✅ (needs creds at runtime) |
| MCP server + spine | `mcp/server.ts`, `mcp/result.ts`, `app/api/[transport]/route.ts` | ✅ verified |
| MCP auth strategy (self + hosted) | `auth/mcp-auth.ts` | ✅ self verified; hosted unit-pathed |
| Protected Resource Metadata (RFC 9728) | `app/.well-known/oauth-protected-resource/route.ts` | ✅ verified (serves JSON + CORS) |
| Tier-A identity tools | `mcp/tools/identity.ts` (`ping`, `check_auth_status`, `get_my_profile`) | ✅ verified |
| LinkedIn client + errors + userinfo | `linkedin/{client,errors,userinfo}.ts` | ✅ built + unit-tested (errors) |
| LinkedIn 3-legged OAuth broker | `auth/linkedin-oauth.ts`, `app/api/oauth/linkedin/{start,callback}/route.ts` | ✅ built (needs live LinkedIn app to verify) |
| Identity / accounts / users services | `services/{identity,accounts,users}.ts` | ✅ built (DB-dependent) |
| WorkOS web login | `auth/web-auth.ts`, `proxy.ts`, `app/callback/route.ts` | ✅ built (needs WorkOS creds to verify) |
| `/connect` page + authed shell | `app/(app)/layout.tsx`, `app/(app)/connect/page.tsx`, `components/connect/CopyButton.tsx` | ✅ built (renders status, copy config, connect/reconnect) |

## Verification log

`bun run typecheck` ✅ · `bun run lint` ✅ · `bun test` ✅ (16 pass) · `bun run db:generate` ✅ (9 tables)

Self-mode MCP over real HTTP (`bun run dev`, equivalent to MCP Inspector):
- Authless POST `/api/mcp` → **401** + `WWW-Authenticate: Bearer … resource_metadata="…/.well-known/oauth-protected-resource"` ✅ (never authless)
- Wrong bearer → **401** ✅
- PRM `GET /.well-known/oauth-protected-resource` → `{"resource":"http://localhost:3000/api/mcp","authorization_servers":[]}` + CORS ✅
- Authenticated `initialize` → `serverInfo {name:"liaison",version:"0.1.0"}`, tools capability ✅
- `tools/list` → `ping`, `check_auth_status`, `get_my_profile` ✅
- `tools/call ping` → `pong @ … (mode: self)` ✅ (auth context reaches tools)
- `tools/call check_auth_status` (no DB) → graceful `isError:true` "DATABASE_URL is not set" ✅ (no crash)

## Needs live credentials to finish verifying M1

Operator: fill `.env.local`, then:
1. `DATABASE_URL` (Neon) → `bun run db:migrate` → re-run `check_auth_status` (expect "connected: no" + budget, no error).
2. LinkedIn test app (`LINKEDIN_CLIENT_ID/SECRET/REDIRECT_URI`) + `TOKEN_ENCRYPTION_KEY` + Upstash → visit `/connect` → **Connect LinkedIn** → `get_my_profile` returns real name/URN.
3. Hosted mode: set `DEPLOYMENT_MODE=hosted` + WorkOS vars (`WORKOS_API_KEY`, `WORKOS_CLIENT_ID`, `WORKOS_COOKIE_PASSWORD`, `WORKOS_AUTHKIT_DOMAIN`, `NEXT_PUBLIC_WORKOS_REDIRECT_URI`) → add `/api/mcp` to Claude → OAuth → `check_auth_status`.

## Review & hardening (post-build adversarial 3-lens review)

20 findings (0 CRITICAL / 6 HIGH / 9 MEDIUM / 5 LOW). **Fixed:**
- JWT algorithm pinned to RS256 (no alg confusion).
- Self-mode bearer compare → double-HMAC fixed-length (no token-length side-channel).
- `AuthInfo.token` carries a SHA-256 reference, not the raw bearer (confused-deputy defense).
- LinkedIn callback re-verifies session owner == state owner (hosted); atomic `getdel` for state; `try/catch` on token-exchange JSON; reflected LinkedIn error sanitized.
- `ensureUser` → single atomic upsert (no undefined-row race).
- `proxy.ts` reads `DEPLOYMENT_MODE` defensively (no silent hosted→self fallthrough on typo).
- `analytics_snapshots` gained a `userId` FK (+owner index) for Tier B per-user isolation.
- Quota incr+expire atomic via pipeline; logger redaction broadened (+depth 6); structured-content `as unknown` casts removed; PRM returns 404 in self mode.

**Deferred (with rationale):**
- `server-only` import guards: the package throws outside Next's `react-server` condition, which breaks `bun test` (test files import the secret modules). No client imports exist today; server-only-by-placement holds. Revisit if a boundary risk appears.
- `check_auth_status` returns the user's OWN person URN (their identity, their session, needed as posting author) — intentional, not a leak.
- `CallerIdentity.authProviderId` naming kept (semantically correct; `self` is a valid provider id).

## Open questions / to confirm

- **WorkOS MCP token `aud`**: we verify `audience = MCP_RESOURCE_URL` (per MCP doc). Confirm AuthKit stamps the resource URL (not the WorkOS project id) by decoding a real token; adjust `requireWorkOSVerifyConfig`/`verifyMcpToken` if needed.
- **WorkOS dashboard**: enable DCR and/or CIMD; register Claude callbacks (`https://claude.ai/api/mcp/auth_callback`, `.com` variant) + loopback for Claude Code; set the AuthKit redirect to `/callback`.
- **LinkedIn `LINKEDIN_API_VERSION`** rolls monthly — re-confirm current value before each LinkedIn-touching milestone.
- **userinfo `locale`** may be string or `{country,language}` — mapper handles both; confirm live shape.
- **Self-mode web app** is currently an open single-user dashboard (no login); fine for a private deployment, revisit if exposed.

## Notes

- Local dev verification used a gitignored `.env.local` (self mode, dummy token + generated key). Not committed.
- New deps added (allowed): `@workos-inc/authkit-nextjs@4.1.1`, `jose@6.2.3` (direct), `@types/bun` (dev). Pinned versions (`@modelcontextprotocol/sdk@1.26.0`, `mcp-handler`, `next`, `react`) untouched.

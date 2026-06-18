@AGENTS.md

# CLAUDE.md — Liaison

Standing context for any agent working in this repo. Read before each session. The full spec lives in `BUILD_PROMPT.md`; this file is the distilled, always-applicable rulebook.

## What this is

**Liaison** is an open-source product with **two front doors over one backend**: a **remote (hosted) MCP server** that lets Claude operate a person's LinkedIn presence, and a **premium web app** for composing, scheduling, planning, brand voice, analytics, and managing the Claude connection. One Next.js app on **Vercel (Bun runtime)**, shared auth + database + services + LinkedIn client. MIT-licensed. Tagline: _"Your line to LinkedIn."_

## Project facts (already scaffolded — do not re-scaffold)

- Next.js **16**, React **19**, Tailwind **4**, TypeScript. **No `src/` directory** — all code at the project root; import alias `@/*` → `./*` (e.g. `@/services/posts`, `@/mcp/server`, `@/lib/format`).
- **Bun** everywhere (package manager, dev runtime, test runner). Never use npm/npx — use `bun`, `bunx`, `bun add`, `bun test`. Runs on the **Bun runtime** locally and on Vercel (`"bunVersion": "1.x"`; scripts use `bun --bun next …`). Keep core logic on standard Web/Node-compatible APIs (no hard dependency on Bun-only APIs in shared code).
- **Version-locked in `bun.lock`** — do not change pinned versions: `mcp-handler@1.1.0`, `@modelcontextprotocol/sdk@1.26.0` (**pinned exactly; mcp-handler's peer requires this exact version**), `zod@^3`, `drizzle-orm`, `drizzle-kit`, `@neondatabase/serverless`, `@upstash/redis`, `pino`, shadcn/ui CLI. Use `bun add` only for genuinely new packages; respect the lockfile.
- MCP endpoint: **`app/api/[transport]/route.ts`** (mcp-handler, `basePath: "/api"`) → served at **`/api/mcp`**. Register tools with `server.registerTool(name, { title, description, inputSchema }, handler)`.
- This is Next 16 + React 19: `params`/`searchParams` are async.

## The rule that overrides everything: compliance

1. **Official LinkedIn API only in the core.** No scraping, no internal/"voyager" endpoints, no cookie-session hacks — ever. Third-party data appears only in the opt-in, off-by-default **enrichment** layer (Tier C).
2. **The MCP is never authless.** It can post and delete on someone's LinkedIn; every request is authenticated and isolated per user.
3. **Never persist LinkedIn profile data beyond the person/organization URN.** Fetch-and-return only.
4. **Honest tracking.** Show only official-API data or first-party data Liaison itself records. Label anything unavailable as "not available via LinkedIn's API for this account type." Never invent or scrape metrics.
5. **Least-privilege scopes.** Default to Consumer scopes; org scopes only when configured.
6. **Respect rate limits.** Track quota; back off on 429.

If a requested capability would require scraping or violating LinkedIn ToS, **stop and flag it** — propose the compliant alternative (official endpoint, Tier B partner access, or opt-in Tier C) instead.

## LinkedIn API tiering (memorize)

- **Tier A — Member (Consumer, works immediately).** Scopes `openid profile email w_member_social`. Auth + read own profile (OpenID `userinfo`) + post/comment/react as the authenticated member (Posts API). This is the core; build it first and make it excellent.
- **Tier B — Organization (requires partner approval).** Scopes `w_organization_social r_organization_social rw_organization_admin`. Company-page posting + analytics + moderation. **Degrade gracefully** when not approved.
- **Tier C — Enrichment (third-party, OFF by default).** Behind a `ProviderAdapter`; only registered when `ENRICHMENT_PROVIDER` is set; always shows a compliance notice.

**Analytics reality:** the Consumer API does **not** give personal-profile impressions/follower analytics, and own-post social actions need the restricted `r_member_social` scope. So personal engagement analytics are limited/unavailable — say so plainly. Full engagement analytics exist only for company pages (Tier B). Liaison's personal-account analytics are therefore **first-party** (cadence, streaks, consistency, draft→publish funnel, scheduling adherence, posting-time heatmap, hashtag/format trends) derived from our own publish log.

> Before implementing any LinkedIn call, **fetch the current official docs** (`developer.linkedin.com`, `learn.microsoft.com/.../linkedin/`). Confirm endpoint, media-upload flow, version header, and field shapes. Do not code LinkedIn shapes from memory.

## Deployment modes

Switched by `DEPLOYMENT_MODE`:

- **`self`** — single-tenant, you run it. Public signup off; web app is your private dashboard. MCP auth = a single static `SELF_MCP_TOKEN` you set and paste into Claude.
- **`hosted`** — multi-tenant. Anyone signs up via the web app, connects their own LinkedIn, gets a per-user MCP credential. Full OAuth 2.1 for Claude; **strict per-user isolation**.

**Authenticating the MCP (both modes):** hosted → Claude runs OAuth 2.1 (PKCE/DCR) against Liaison; the user logs in (same identity as the web app) and consents. self → connector bearer is `SELF_MCP_TOKEN`. LinkedIn-touching tools require LinkedIn to be connected first; otherwise return _"Connect your LinkedIn at {APP_URL}/connect."_

## Stack & conventions

- **MCP:** `mcp-handler@1.1.0` + `@modelcontextprotocol/sdk@1.26.0` (pinned) + `zod@^3`. Transport: **Streamable HTTP** (SSE only behind a flag). Endpoint: `app/api/[transport]/route.ts` → `/api/mcp`.
- **DB (primary):** Postgres on **Neon** via **Drizzle ORM**. Config `drizzle.config.ts`; schema `db/schema.ts`; migrations `db/migrations/`. **Redis (Upstash)** for token cache, rate-limit counters, and the cron publish lock.
- **Auth (web + MCP, unified):** OAuth 2.1 + PKCE + DCR; serve Protected Resource Metadata at `/.well-known/oauth-protected-resource`. Prefer a managed provider (`AUTH_PROVIDER`: workos | stytch | clerk | self) over a hand-rolled AS.
- **LinkedIn auth:** OAuth 2.0 three-legged at `/api/oauth/linkedin/*`; refresh as needed.
- **Web UI:** Tailwind 4 + shadcn/ui, Recharts. Premium, minimal, Apple-like: near-white surfaces, one restrained accent, SF-style/Inter type, soft depth, responsive. The LinkedIn preview must match real LinkedIn rendering (incl. the "…see more" fold) so it's trustworthy.
- **Validation:** Zod on every tool input and server action.
- **Errors:** map LinkedIn responses — 401→reconnect, 403→explain tier/scope, 429→backoff+quota, 422→field errors. Never leak stack traces or tokens.
- **Versioning header:** `LinkedIn-Version: {YYYYMM}` + `X-Restli-Protocol-Version: 2.0.0` on every LinkedIn request (verify current).
- LinkedIn REST goes through `linkedin/client.ts` only — never `fetch` LinkedIn directly from a tool or page.

## Architecture rule

**Shared `services/` layer** (posts, drafts, schedule, analytics, brand) holds all domain logic. **MCP tools are thin wrappers over services; web-app pages/actions are thin UI over the same services.** Never duplicate logic between the two surfaces.

## Repo map (no `src/`; everything at root)

- `app/(marketing)/` — landing. `app/(app)/*` — authenticated dashboard (dashboard, composer, drafts, calendar, campaigns, analytics, connect, settings).
- `app/api/[transport]/route.ts` — MCP endpoint (mcp-handler) → `/api/mcp`.
- `app/api/oauth/linkedin/*` — LinkedIn OAuth broker.
- `app/api/cron/publish/route.ts` — scheduled-post publisher (gated by `CRON_SECRET`, Redis-locked).
- `services/*` — shared domain logic (the heart).
- `mcp/*` — `server.ts` + `tools/*` + `prompts/*` + `resources/*`.
- `linkedin/*` — versioned client + Posts/media/userinfo/org wrappers + error mapping.
- `auth/*` — `mcp-auth.ts`, `linkedin-oauth.ts`, `tokens.ts`.
- `store/*` — redis, quota, lock. `db/*` — Drizzle schema + Neon client + migrations.
- `lib/*` — schemas, ratelimit, og (link preview), format, logger.
- `components/ui/*` — shadcn/ui. `components/*` — composer, linkedin-preview, calendar, charts.

## Tool surface (target 20+)

Tier A: `get_my_profile`, `check_auth_status`, `create_text_post`, `create_link_post`, `create_image_post`, `create_document_post`, `create_video_post`, `create_poll`_, `update_post`, `delete_post`, `comment_on_post`, `reply_to_comment`, `react_to_post`, `get_post_comments`_, `save_draft`, `list_drafts`, `update_draft`, `delete_draft`, `schedule_post`, `list_scheduled_posts`, `cancel_scheduled_post`, `get_content_calendar`, `format_for_linkedin`, `preview_link`, `lint_post`.
Tier B: `list_managed_organizations`, `create_org_post`, `update_org_post`, `delete_org_post`, `get_org_post_analytics`, `get_org_follower_stats`, `get_org_page_statistics`, `moderate_org_comments`.
Tier C (gated): `enrich_profile`, `search_people`, `search_companies`.
Prompts: `draft_thought_leadership`, `repurpose_article`, `weekly_content_plan`, `engagement_reply`.
Resources: `liaison://drafts`, `liaison://schedule`, `liaison://guidelines`, `liaison://account`.

\* Build only if the current Posts API / member scopes support it; otherwise omit and note in README.

## Commands (Bun)

- `bun install` · `bun add <pkg>` / `bun add -d <pkg>` (new packages only)
- `bun run dev` — local app (MCP at `http://localhost:3000/api/mcp`)
- `bun run build` · `bun run start`
- `bun test` — unit tests (built-in runner)
- `bun run inspect` — `bunx @modelcontextprotocol/inspector` (use **Streamable HTTP**)
- `bun run db:generate` · `bun run db:migrate` · `bun run db:studio` — drizzle-kit
- `bun run lint` · `bun run typecheck`

## How to work here

- **Update `BUILD_TRACKER.md`** as you go (milestones, per-feature status, decisions, open questions).
- **Feature-by-feature.** Build → run → **verify in MCP Inspector against a real _test_ LinkedIn app** (and in the web UI) → then mark done. No "should work."
- **Never work on `main`.** Feature branches only. **Commit only after a feature is verified.** No worktrees unless explicitly requested.
- **Build shared `services/` first**, then thin MCP tools and thin web UI over them.
- **Do not re-scaffold, do not change pinned versions, respect `bun.lock`.**
- **Ground in official docs** before each LinkedIn/MCP/Vercel/Bun step; cite the doc URL in a comment for non-obvious shapes.
- **Ask before scope creep or product decisions.** Do not invent behavior.
- **Never fabricate** API limits, fields, or analytics. If unknown, say what's unknown and how to confirm.
- Keep `README.md` honest about tiering + hosted/self and production-grade; update `.env.example` whenever a variable is added.

## Security checklist (must hold at all times)

- [ ] Tokens AES-256-GCM encrypted; key from env; never logged.
- [ ] Per-user token + data isolation enforced (hosted multi-tenant).
- [ ] MCP never authless; bearer verified on every call; PKCE + PRM (hosted) / `SELF_MCP_TOKEN` (self).
- [ ] No LinkedIn profile data stored beyond URN.
- [ ] Tier C disabled unless configured; compliance notice shown.
- [ ] No scraping / internal endpoints in the codebase.
- [ ] HTTPS only; `ALLOWED_ORIGINS` enforced; cron route secret-gated; secrets only via env.

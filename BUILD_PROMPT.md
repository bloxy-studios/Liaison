# Build Prompt — **Liaison**: an open-source LinkedIn MCP + web app for Claude

> Paste this entire document into Claude Code as the working brief. It is written **to you, the implementing agent.** Read it fully before writing code. Where it references live API behavior, **verify against current official docs first** — do not rely on training data.

---

## 0. Mission

Build **Liaison** — a production-grade, open-source product with **two front doors over one backend**:

1. A **remote (hosted) MCP server** that lets Claude (Claude.ai, Desktop, mobile, Cowork, Claude Code) operate a person's LinkedIn presence.
2. A **web app** — a premium, human-facing control surface for composing, scheduling, planning, brand voice, analytics/tracking, and managing the Claude connection.

Both share the same auth, database, domain services, and LinkedIn client. MIT-licensed. Hosted on **Vercel**, built and run with **Bun**. Name: **Liaison**, tagline: *"Your line to LinkedIn."*

---

## 0.1 Starting point — the repo is ALREADY scaffolded

A human has already created this project. **Do not re-scaffold.** Specifically:

- Next.js **16**, React **19**, Tailwind CSS **4**, TypeScript — created via `create-next-app`.
- **No `src/` directory.** All code lives at the project root. The import alias is `@/*` → `./*` (e.g. `@/services/posts`, `@/mcp/server`, `@/lib/format`, `@/components/...`).
- Runs on the **Bun runtime** locally and on Vercel (`"bunVersion": "1.x"` in `vercel.json`; `package.json` scripts use `bun --bun next …`).
- Already installed and **version-locked in `bun.lock`**: `mcp-handler@1.1.0`, `@modelcontextprotocol/sdk@1.26.0` (**pinned exactly — mcp-handler requires this exact version; do not bump**), `zod@^3`, `drizzle-orm`, `drizzle-kit`, `@neondatabase/serverless`, `@upstash/redis`, `pino`, shadcn/ui initialized.
- A working MCP endpoint exists at **`app/api/[transport]/route.ts`** (mcp-handler with `basePath: "/api"`), serving **`/api/mcp`**, currently exposing a `ping` tool.

**Rules:** do not run `create-next-app` again, do not change pinned versions, respect `bun.lock`, use `bun add` only for genuinely new packages, and use Bun for everything (`bun`, `bunx`, `bun add`, `bun test`). This is Next 16 + React 19 — `params`/`searchParams` are async; account for that even if your defaults skew older.

---

## 1. The single most important constraint: LinkedIn API reality

LinkedIn's official API is gated. Design around this honestly. **Three tiers:**

**Tier A — Member (Consumer). Works for everyone immediately, no partnership.**
- Portal products: *Sign In with LinkedIn using OpenID Connect* + *Share on LinkedIn*.
- Scopes: `openid`, `profile`, `email`, `w_member_social`.
- Capabilities: authenticate the member, read *their own* profile via the OpenID `userinfo` endpoint, and **post / comment / react on the authenticated member's own behalf** via the modern Posts API. That is the entire Consumer menu.

**Tier B — Organization / Company Page. Requires partner approval (Community Management API / MDP).**
- Scopes: `w_organization_social`, `r_organization_social`, `rw_organization_admin`.
- Capabilities: post as a company page (member must be page admin), page + post analytics, follower stats, comment moderation.
- Manual review, weeks-long, no public pricing. **Degrade gracefully** when not granted.

**Tier C — Enrichment (third-party providers). OFF by default.**
- For reads LinkedIn does not give individual apps (public-profile lookup, people/company search). Behind a pluggable provider interface; only active if the operator sets a provider + key; always shows a compliance notice.

**Hard rules from LinkedIn policy — enforce in code and docs:**
- **Never persist LinkedIn profile data beyond the person/organization URN.** No caching names, emails, headlines, connections. Fetch-and-return only.
- Respect rate limits (app default on the order of 100k calls/day; some endpoints far tighter). Track quota + back off.
- Request only the scopes a given deployment needs.
- **Critical analytics honesty:** the Consumer (Tier A) API does **not** expose impressions/follower analytics for a personal profile, and reading even your own posts' social actions requires the restricted `r_member_social` scope. So for personal accounts, engagement analytics are limited/unavailable — the product must **say so plainly, never fabricate numbers, never scrape.** Full engagement analytics exist only for company pages (Tier B).

> Before implementing any LinkedIn call, **fetch the current official docs** (`developer.linkedin.com`, `learn.microsoft.com/.../linkedin/`). Confirm the current Posts API endpoint, media-upload flow, version header, and field shapes. Do not hardcode shapes from memory.

---

## 2. Non-negotiable principles

1. **Official API only** in the core. Third-party data appears only in opt-in Tier C.
2. **The MCP is never authless.** It can post and delete on someone's LinkedIn; every request is authenticated and isolated per user.
3. **Security by default.** Tokens encrypted at rest; per-user isolation; secrets never logged; HTTPS only; least-privilege scopes.
4. **Freshness / official-doc grounding.** Read current official docs before coding LinkedIn/MCP/Vercel/Bun specifics; cite the doc URL in a code comment for non-obvious shapes.
5. **Honest tracking.** Show only what the official API returns (or first-party data Liaison itself records). Label anything unavailable as "not available via LinkedIn's API for this account type." Never invent metrics.
6. **Ship verified.** Test every tool against a real (test) LinkedIn app before marking it done.

---

## 3. Tech stack (already pinned in `bun.lock` — current as of scaffold)

- **Runtime + toolchain: Bun** (package manager, dev runtime, test runner). Use it for everything.
- **Framework / host:** Next.js **16** (App Router) + React **19** on **Vercel** with the **Bun runtime** (`"bunVersion": "1.x"`) on **Fluid compute**. Next.js still bundles via Turbopack/Webpack; Bun is the underlying runtime. *(Bun runtime on Vercel is public beta — fine here; minor caveats around source maps / bytecode caching.)*
  - **Portability rule:** keep core logic on standard Web/Node-compatible APIs so self-hosters can run on Node. Do **not** hard-depend on Bun-only APIs (`Bun.serve`, `bun:sqlite`) in shared code — hide any Bun-native perf API behind an adapter with a Node fallback.
- **MCP:** `mcp-handler@1.1.0` + `@modelcontextprotocol/sdk@1.26.0` (**pinned exactly — mcp-handler's peer requirement; do not change**) + `zod@^3`. Transport: **Streamable HTTP** (SSE only behind a flag). Endpoint route: `app/api/[transport]/route.ts` with `basePath: "/api"` → served at `/api/mcp`. Register tools with `server.registerTool(name, { title, description, inputSchema }, handler)`.
- **Database (primary):** Postgres on **Neon** via **Drizzle ORM** (`drizzle-orm` + `drizzle-kit`, `@neondatabase/serverless`). Holds users, LinkedIn accounts, drafts, schedule, publish log, analytics snapshots, audit log, brand voice, templates. Config in `drizzle.config.ts`; schema at `db/schema.ts`; migrations in `db/migrations/`.
- **Redis (operational):** **Upstash** (`@upstash/redis`, via Vercel Marketplace) for token cache, rate-limit/quota counters, the cron publish lock (prevent double-publish), and SSE session state if enabled.
- **Auth (web + MCP, unified):** OAuth 2.1 + PKCE + DCR for the MCP; the same provider powers web-app login so the web user and the MCP user are one identity. **Prefer a managed provider** (`AUTH_PROVIDER`: workos | stytch | clerk | self) over hand-rolling an authorization server. Self-hosted AS is a documented fallback.
- **LinkedIn auth:** OAuth 2.0 three-legged, brokered server-side.
- **Web UI:** **Tailwind CSS 4 + shadcn/ui** (CLI already initialized), Recharts for charts. Premium, minimal, Apple-like (see §8).
- **Validation:** Zod for every tool input and every server action.
- **Testing:** `bun test` (built-in) + the official **MCP Inspector** (`bunx @modelcontextprotocol/inspector`) for manual tool verification.
- **Observability:** structured logging (pino), optional Sentry.

> Verify current `mcp-handler` route/auth conventions and the Drizzle/Neon setup from their official docs before extending the scaffold.

---

## 4. Architecture

```
        Claude clients                         Humans (browser)
   (claude.ai / Desktop / mobile /                   │
    Cowork / Claude Code)                            │
        │  Streamable HTTP + OAuth 2.1               │  web app login (same identity)
        ▼                                            ▼
 app/api/[transport]  ◄──── ONE NEXT.JS APP ON VERCEL (Bun runtime) ────►  app/(app)/* dashboard
   (served at /api/mcp)        │                          │
        └──────────────► services/ (shared domain logic) ◄┘
                      posts • drafts • schedule • analytics • brand
                          │                         │
                          ▼                         ▼
                linkedin/client (official)    Postgres (Neon) + Redis (Upstash)
                          │
                          ▼
                  LinkedIn Official API
```

**Key rule: shared `services/` layer.** MCP tools are thin wrappers over services; web-app pages/actions are thin UI over the *same* services. Never duplicate domain logic between the two surfaces. All LinkedIn REST goes through `linkedin/client.ts` only — never `fetch` LinkedIn directly from a tool or page.

Two auth layers, distinct:
- **Layer 1 (Claude ↔ Liaison):** MCP OAuth 2.1. Serve Protected Resource Metadata at `/.well-known/oauth-protected-resource`; support DCR + PKCE; honor Claude.ai-surface callbacks and Claude Code loopback redirects.
- **Layer 2 (Liaison ↔ LinkedIn):** 3-legged OAuth at `/api/oauth/linkedin/*`; exchange code, encrypt + store token keyed to the user, refresh as needed.

---

## 5. Deployment modes (hosted vs. run it yourself)

A single env, `DEPLOYMENT_MODE`, switches behavior:

**`self` — you run it yourself (single-tenant).**
- You bring your own LinkedIn app credentials and deploy to your own Vercel (or run locally with Bun). Public signup is disabled; the web app is *your* private dashboard.
- The MCP still requires auth: set a single static bearer `SELF_MCP_TOKEN` and paste it into Claude's connector as the secret. One user, one token — a stranger who finds your URL cannot post as you.

**`hosted` — shared multi-tenant instance.**
- Anyone signs up via the web app, authenticates, connects their *own* LinkedIn, and gets a per-user MCP endpoint/credential.
- Full OAuth 2.1 for Claude. **Strict per-user isolation** — a user's tools only ever touch that user's LinkedIn tokens and data.

### Authenticating the MCP (both modes — never skip)
- **Hosted:** Claude adds the connector → OAuth 2.1 (PKCE/DCR) against Liaison → the user logs in (same account as the web app) and consents → Claude receives a bearer scoped to that user. LinkedIn-touching tools require the user to have connected LinkedIn first; if not, they return: *"Connect your LinkedIn at {APP_URL}/connect, then try again."*
- **Self:** the connector's bearer/secret is `SELF_MCP_TOKEN`.

---

## 6. Data model

### Postgres (Drizzle) — primary, durable, relational (`db/schema.ts`)
- `users` — id, auth_provider_id, email, timezone, role, created_at.
- `linkedin_accounts` — id, user_id, **person_urn (only identity field stored)**, scopes, tier, connected_at, encrypted_token (AES-256-GCM), token_expires_at.
- `drafts` — id, user_id, content, media (jsonb), visibility, pillar, tags, created/updated.
- `scheduled_posts` — id, user_id, draft_id?, content, media, publish_at, timezone, status (`scheduled|publishing|published|failed|canceled`), attempts, last_error, published_post_urn.
- `publish_log` — id, user_id, post_urn, published_at, source (`mcp|web`), draft_id?, content_snapshot.
- `analytics_snapshots` — id, target_type (`org_post|org_page`), target_urn, captured_at, metrics (jsonb). *(Populated for Tier B; first-party metrics are derived from publish_log, not stored here.)*
- `audit_log` — id, user_id, action, source (`mcp|web`), params_redacted (jsonb), result, created_at.
- `brand_voice` — user_id, tone, pillars (jsonb), do_words, dont_words, signature_cta.
- `templates` — id, user_id, name, body, pillar.
- *(Stretch)* `workspaces`, `workspace_members`.

### Redis (Upstash) — operational
- Token cache (TTL), rate-limit/quota counters, **cron publish lock** (concurrent cron invocations never double-publish), SSE session state if enabled.

Encryption: AES-256-GCM, key from `TOKEN_ENCRYPTION_KEY`; never log decrypted tokens. Scheduling is driven by a Postgres query (`publish_at <= now() AND status='scheduled'`), guarded by a Redis lock.

---

## 7. The tool catalog (build all of these — 20+)

Each tool: Zod-validated input, structured output, scope/endpoint noted, graceful errors; implemented as a thin wrapper over `services/`.

### Tier A — Member tools (Consumer scopes — ship first)
**Identity & status**
1. `get_my_profile` — authenticated member's profile from OpenID `userinfo` (return only; never store beyond URN).
2. `check_auth_status` — token present/valid, scopes, expiry, tier, current quota. The "am I connected?" tool.

**Publishing (Posts API, `w_member_social`)**
3. `create_text_post` — params: `content`, `visibility` (`PUBLIC|CONNECTIONS`).
4. `create_link_post` — post with a URL that renders a link preview.
5. `create_image_post` — upload 1–N images (single or carousel) + per-image `altText`.
6. `create_document_post` — upload a PDF/document as a document post.
7. `create_video_post` — upload a video + optional thumbnail.
8. `create_poll`* — only if the current Posts API supports member polls.
9. `update_post` — edit commentary by URN.
10. `delete_post` — delete by URN.

**Engagement (`w_member_social`)**
11. `comment_on_post` — comment by URN.
12. `reply_to_comment` — reply to a comment.
13. `react_to_post` — LIKE/CELEBRATE/SUPPORT/LOVE/INSIGHTFUL/FUNNY.
14. `get_post_comments`* — read comments; detect + degrade if `r_member_social` isn't granted.

**Drafts, scheduling & calendar (server-side, fully compliant)**
15. `save_draft` · 16. `list_drafts` · 17. `update_draft` · 18. `delete_draft`
19. `schedule_post` — queue for a future timestamp (timezone-aware; published by cron).
20. `list_scheduled_posts` · 21. `cancel_scheduled_post`
22. `get_content_calendar` — upcoming schedule as a calendar view (resource-backed).

**Authoring assists (pure utilities — high value, zero API risk)**
23. `format_for_linkedin` — line-break hygiene, hashtag normalization, hook optimization, optional unicode styling.
24. `preview_link` — fetch Open Graph metadata so the user sees how a link will render.
25. `lint_post` — validate against LinkedIn constraints + best practices; return pass/fail + specific fixes.

### Tier B — Organization tools (partner approval; degrade gracefully)
26. `list_managed_organizations` · 27. `create_org_post` · 28. `update_org_post` · 29. `delete_org_post`
30. `get_org_post_analytics` — impressions, clicks, reactions, comments, shares.
31. `get_org_follower_stats` — followers + demographics over time.
32. `get_org_page_statistics` — page views + visitor demographics.
33. `moderate_org_comments` — list / hide / delete comments on org posts.

### Tier C — Enrichment (OFF by default, provider-gated, compliance notice)
34. `enrich_profile` · 35. `search_people` · 36. `search_companies`
> Behind a `ProviderAdapter`. If `ENRICHMENT_PROVIDER` is unset, do not register these (or return "enrichment disabled"). README documents compliance responsibility.

### MCP prompts & resources
- **Prompts:** `draft_thought_leadership`, `repurpose_article`, `weekly_content_plan`, `engagement_reply`.
- **Resources:** `liaison://drafts`, `liaison://schedule`, `liaison://guidelines` (brand voice + best-practice cheat sheet, read from `brand_voice`), `liaison://account` (connection/scope/quota — no PII beyond URN).

---

## 8. The web app (premium, you own the polish)

Apple-like, minimal. Tailwind 4 + shadcn/ui, generous whitespace, near-white surfaces, one restrained accent, SF-style/Inter type, soft depth (subtle shadows, 1px borders), fully responsive.

**Pages / features**
1. **Sign in & onboarding** — provider login; connect LinkedIn (3-legged); guided "Add to Claude" with the user's personal MCP URL and connector steps.
2. **Connection & MCP panel** (`/connect`) — MCP endpoint URL, live status (Claude + LinkedIn), granted scopes/tier, copy "Add to Claude" config, regenerate/revoke credentials.
3. **Composer** (`/composer`) — write with a **pixel-accurate LinkedIn preview** (desktop + mobile, with the "…see more" fold at the correct cut), live lint (char/hashtag count, hook strength, link rules), media upload + alt text, visibility selector, and actions: post now / schedule / save draft / generate variants.
4. **Drafts library** (`/drafts`) — grid of drafts (from web or Claude); edit, preview, schedule, duplicate, tag by content pillar.
5. **Content calendar** (`/calendar`) — month/week view; drag to reschedule; color by status and by pillar; quick-add.
6. **Campaigns & series** (`/campaigns`) — group posts into a series; recurring cadence templates ("3×/week, Mon/Wed/Fri 9am"); content-pillar planning; a kanban (Idea → Draft → Scheduled → Published).
7. **Analytics & tracking** (`/analytics`) — **honest, two-part:**
   - *First-party publishing analytics* (always available, derived from `publish_log`/`scheduled_posts`): posting cadence + streaks, consistency score, draft→publish funnel, scheduling adherence (planned vs actually posted), volume over time, posting-time heatmap, hashtag/format usage trends, variant comparison, best-time suggestions from the user's own history.
   - *Engagement analytics* — only where the official API permits. **Personal accounts:** impressions/follower data are not available via the Consumer API, and own-post social actions need `r_member_social`; the UI states this plainly. **Company pages (Tier B):** full analytics — impressions, reactions/comments/shares per post, follower growth + demographics, page views + visitor demographics.
   - Never display scraped or invented numbers.
8. **Brand voice & templates** (`/settings/brand`) — tone, content pillars, do/don't word lists, signature CTA, saved templates. Exposed to the MCP as `liaison://guidelines` so Claude keeps posts on-brand automatically.
9. **Audit log** (`/settings/activity`) — every action (Claude or web), with timestamp, source, and result. Trust + transparency.
10. **Settings** (`/settings`) — timezone, default visibility, notifications, deployment/tier status; hosted: account/usage; self: single-user config.
11. **(Stretch) Workspaces/teams** — multiple LinkedIn accounts, roles, and an approval workflow (a draft must be approved before scheduling). Gated behind `DEPLOYMENT_MODE=hosted` + feature flag. Great for agencies.

---

## 9. Scheduling (Vercel Cron)
- `app/api/cron/publish/route.ts` runs every ~5 min, guarded by `CRON_SECRET`.
- It acquires a Redis lock, selects due `scheduled_posts`, publishes via the Posts API with each user's token, writes `publish_log`, marks status, retries transient failures with backoff, releases the lock.
- `vercel.json` declares the cron and `maxDuration` (respect plan limits; Fluid raises practical ceilings — verify current).
- LinkedIn has no native member-post scheduling, so this queue is the mechanism; document that publishing depends on the deployment being live at the scheduled time.

---

## 10. Security & compliance checklist
- [ ] Tokens AES-256-GCM encrypted at rest; key from env; never logged.
- [ ] Per-user token + data isolation strictly enforced (hosted multi-tenant).
- [ ] **MCP never authless**; bearer verified on every tool call; PKCE + PRM in place (hosted); `SELF_MCP_TOKEN` required (self).
- [ ] Least-privilege LinkedIn scopes; org scopes only when configured.
- [ ] **No LinkedIn profile data stored beyond URN.**
- [ ] Tier C disabled unless configured; compliance notice surfaced.
- [ ] No scraping / internal ("voyager") endpoints anywhere.
- [ ] HTTPS only; `ALLOWED_ORIGINS` enforced; security headers set; cron route secret-gated.
- [ ] Secrets only via env; `.env.example` documents every var; nothing secret committed.
- [ ] `SECURITY.md` with a disclosure process.

---

## 11. Resilience & rate limiting
- Versioned LinkedIn client (`linkedin/client.ts`) sets `LinkedIn-Version: {YYYYMM}` + `X-Restli-Protocol-Version: 2.0.0` on every request (verify current requirements).
- Error mapping: 401→reconnect prompt, 403→explain tier/scope, 429→backoff + report quota, 422→field errors. Never leak stack traces or tokens.
- Exponential backoff with jitter on 429/5xx; capped retries.
- Per-user daily quota counters in Redis with friendly near-limit warnings.

---

## 12. Environment variables
Full template lives in `.env.example` (already in the repo). Keys: `DEPLOYMENT_MODE`, `SELF_MCP_TOKEN`, `NEXT_PUBLIC_APP_URL`, `MCP_BASE_URL`, `LINKEDIN_CLIENT_ID/SECRET/REDIRECT_URI`, `LINKEDIN_API_VERSION` (YYYYMM), `LINKEDIN_SCOPES`, `LINKEDIN_ORG_SCOPES`, `AUTH_PROVIDER` (+ provider keys), `TOKEN_ENCRYPTION_KEY` (32-byte base64), `DATABASE_URL` (Neon), `KV_REST_API_URL`/`KV_REST_API_TOKEN` (Upstash), `CRON_SECRET`, `ENRICHMENT_PROVIDER`/`ENRICHMENT_API_KEY` (unset = disabled), `LOG_LEVEL`, `SENTRY_DSN`, `ALLOWED_ORIGINS`. Keep `.env.example` updated whenever you add a var.

---

## 13. Repository structure (no `src/`; everything at root; `@/*` → `./*`)
```
liaison/
├─ app/
│  ├─ (marketing)/page.tsx              # landing
│  ├─ (app)/                            # authenticated dashboard
│  │  ├─ layout.tsx  dashboard/  composer/  drafts/  calendar/
│  │  ├─ campaigns/  analytics/  connect/  settings/{page,brand,activity}
│  ├─ api/
│  │  ├─ [transport]/route.ts           # MCP endpoint (mcp-handler, basePath "/api") → /api/mcp
│  │  ├─ oauth/linkedin/{start,callback}/route.ts
│  │  └─ cron/publish/route.ts          # CRON_SECRET-gated, Redis-locked publisher
│  └─ .well-known/
│     ├─ oauth-protected-resource/route.ts
│     └─ oauth-authorization-server/route.ts   # only if AUTH_PROVIDER=self
├─ services/                            # SHARED domain logic (MCP + web) — posts, drafts, schedule, analytics, brand
├─ mcp/
│  ├─ server.ts                         # builds the MCP server; registers tools/prompts/resources
│  ├─ tools/{identity,posts,media,engagement,drafts,scheduling,authoring,organizations,enrichment}.ts
│  ├─ prompts/index.ts  └─ resources/index.ts
├─ linkedin/{client,posts,media,userinfo,organizations,errors}.ts
├─ auth/{mcp-auth,linkedin-oauth,tokens}.ts
├─ store/{redis,quota,lock}.ts
├─ db/{schema,index}.ts  +  db/migrations/
├─ lib/{schemas,ratelimit,og,format,logger}.ts
├─ components/
│  ├─ ui/                               # shadcn/ui
│  └─ {composer,linkedin-preview,calendar,charts,...}.tsx
├─ scripts/inspect.ts
├─ test/                               # bun test
├─ drizzle.config.ts  vercel.json  .env.example  .env.local(uncommitted)
├─ CLAUDE.md  README.md  CONTRIBUTING.md  SECURITY.md  LICENSE(MIT)  BUILD_TRACKER.md
```

`vercel.json` (extend the existing one; verify current limits):
```json
{
  "bunVersion": "1.x",
  "crons": [{ "path": "/api/cron/publish", "schedule": "*/5 * * * *" }],
  "functions": { "app/api/[transport]/route.ts": { "maxDuration": 60 } }
}
```
`package.json` scripts use the Bun runtime: `"dev": "bun --bun next dev"`, `"build": "bun --bun next build"`, `"start": "bun --bun next start"`.

---

## 14. Commands (Bun)
- `bun install` · `bun add <pkg>` / `bun add -d <pkg>` (new packages only).
- `bun run dev` — local app (MCP at `http://localhost:3000/api/mcp`).
- `bun run build` / `bun run start`.
- `bun test` — unit tests (built-in runner).
- `bun run inspect` → `bunx @modelcontextprotocol/inspector` against the local MCP (**Streamable HTTP**; complete OAuth; exercise every tool).
- `bun run db:generate` / `bun run db:migrate` / `bun run db:studio` — drizzle-kit.
- `bun run lint` · `bun run typecheck`.

---

## 15. Deploying to Vercel
1. Push to GitHub; import into Vercel.
2. Confirm `"bunVersion": "1.x"` in `vercel.json`; enable **Fluid compute**.
3. Provision **Neon Postgres** and **Upstash Redis** (Vercel Marketplace); run migrations.
4. Set all env vars (§12), including `DEPLOYMENT_MODE`.
5. Point the LinkedIn app's redirect URI at the deployed callback.
6. Confirm cron + `maxDuration` in `vercel.json`.
7. Deploy. MCP endpoint: `https://<deployment>/api/mcp`; web app at the root.

---

## 16. Connecting in Claude (document in README)
- **Claude.ai / Desktop / mobile / Cowork:** Settings → Connectors → Add custom connector → paste `https://<deployment>/api/mcp` → complete OAuth (hosted) or paste `SELF_MCP_TOKEN` (self) → then connect LinkedIn via the web app. Available on Free (1 connector), Pro, Max, Team, Enterprise; Team/Enterprise need an Owner to add it first.
- **Claude Code:** add the remote server per its MCP docs (loopback OAuth redirect supported).

---

## 17. Open-source hygiene
- **README:** what it is; the honest LinkedIn API tiering + analytics reality; hosted vs self-host; Bun quickstart; tool reference table; compliance statement; a GIF of it working in Claude + the web app.
- **CONTRIBUTING.md**, **SECURITY.md**, MIT **LICENSE**, issue/PR templates.
- Conventional Commits + Changesets; CI: typecheck + lint + `bun test` on PR.
- `examples/` with real prompts ("schedule a week of posts", "turn this PDF into a document post").

---

## 18. How YOU (Claude Code) should work on this
- **Create `BUILD_TRACKER.md` first** and keep it current (milestones, per-feature status, decisions, open questions).
- **Feature-by-feature.** Build → run → **verify in MCP Inspector against a real *test* app** (and in the web UI) → only then mark done. No "should work."
- **Never work on `main`.** Feature branches only. **Commit only after a feature is verified.** No worktrees unless explicitly requested.
- **Build shared `services/` first**, then thin MCP tools and thin web UI over them — never duplicate logic.
- **Do not re-scaffold, do not change pinned versions, respect `bun.lock`.** Use `bun add` only for new packages.
- **Ground in official docs** before each LinkedIn/MCP/Vercel/Bun step; cite the doc URL in a comment for non-obvious shapes.
- **Ask before scope creep or product decisions.** Do not invent behavior.
- **Never fabricate** API limits, fields, or analytics. If unknown, say what's unknown and how to confirm.
- Keep `README.md` production-grade; update `.env.example` whenever a variable is added.

---

## 19. Milestones & acceptance criteria
- **M0 — Scaffold:** ✅ done by the human (Next 16 + Bun runtime + `mcp-handler` `ping` tool verified in Inspector over Streamable HTTP; Tailwind 4 + shadcn initialized). Your job starts at M1.
- **M1 — Auth + modes:** web login + both deployment modes; MCP OAuth (PKCE/DCR/PRM) for hosted and `SELF_MCP_TOKEN` for self; LinkedIn 3-legged OAuth; Drizzle schema + migrations; encrypted tokens; `get_my_profile` + `check_auth_status` return real data; `/connect` page works.
- **M2 — Publishing core:** `posts` service + tools (`create_text_post`, `create_link_post`, `update_post`, `delete_post`) verified on a real test post; **composer with pixel-accurate live preview** in the web app.
- **M3 — Media:** image, document, video posts via the upload flows (MCP + composer).
- **M4 — Engagement + authoring assists:** comments, replies, reactions; `format_for_linkedin`, `preview_link`, `lint_post`, with lint surfaced live in the composer.
- **M5 — Content workflow:** drafts, scheduling, calendar, campaigns + cron publisher firing correctly; prompts + resources; **first-party analytics dashboard**.
- **M6 — Tier B + Tier C + trust:** org tools + org analytics with graceful degradation; optional enrichment adapter; audit log; brand voice + templates feeding the MCP; rate-limit/backoff; observability; docs + examples; CI green.

**Definition of done (whole project):**
1. Web app + MCP both deployed on Vercel (Bun runtime); MCP addable to Claude via OAuth (hosted) or token (self).
2. Both deployment modes work; **MCP is never authless**; strict per-user isolation in hosted mode.
3. 20+ tools, all Tier A verified against a real test LinkedIn app; Tier B/C degrade gracefully.
4. Shared `services/` layer; no duplicated logic between MCP and web.
5. Zero scraping/internal endpoints; no profile data stored beyond URN; tokens encrypted.
6. Analytics are honest — first-party + official only, with unavailable metrics clearly labeled.
7. README explains tiering + hosted/self honestly; Bun quickstart works for a fresh self-hoster.
8. CI passes (typecheck, lint, `bun test`).

---

*Brand:* product name **Liaison**, tagline candidate **"Your line to LinkedIn."** Minimal wordmark; if a mark is added, favor clean geometric understatement consistent with a premium developer tool. Alternates considered: Portico, Herald, Vouch.

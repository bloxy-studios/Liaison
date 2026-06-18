/**
 * Drizzle schema — Liaison primary store (Postgres / Neon).
 *
 * Compliance: for LinkedIn accounts we persist ONLY the person/organization
 * URN as identity (plus scopes, tier, encrypted token, expiry). No names,
 * emails, headlines, or connections are ever stored. See CLAUDE.md.
 */
import {
  pgTable,
  pgEnum,
  uuid,
  text,
  timestamp,
  integer,
  jsonb,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";

// ── Enums ─────────────────────────────────────────────────────────
export const userRole = pgEnum("user_role", ["user", "admin"]);
export const linkedinTier = pgEnum("linkedin_tier", ["member", "organization"]);
export const postVisibility = pgEnum("post_visibility", ["PUBLIC", "CONNECTIONS"]);
export const scheduledStatus = pgEnum("scheduled_status", [
  "scheduled",
  "publishing",
  "published",
  "failed",
  "canceled",
]);
export const actionSource = pgEnum("action_source", ["mcp", "web"]);
export const analyticsTarget = pgEnum("analytics_target", ["org_post", "org_page"]);

// ── Shared column types ───────────────────────────────────────────
type MediaItem = {
  category: "image" | "document" | "video";
  assetUrn?: string;
  altText?: string;
  title?: string;
};

// ── Tables ────────────────────────────────────────────────────────
export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Stable identity from the auth provider (WorkOS `sub`); single id across web + MCP.
    authProviderId: text("auth_provider_id").notNull(),
    email: text("email"),
    timezone: text("timezone").notNull().default("UTC"),
    role: userRole("role").notNull().default("user"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [uniqueIndex("users_auth_provider_idx").on(t.authProviderId)],
);

export const linkedinAccounts = pgTable(
  "linkedin_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // The ONLY LinkedIn identity field stored: urn:li:person:{id} or urn:li:organization:{id}.
    personUrn: text("person_urn").notNull(),
    scopes: text("scopes").notNull().default(""),
    tier: linkedinTier("tier").notNull().default("member"),
    encryptedToken: text("encrypted_token").notNull(),
    encryptedRefreshToken: text("encrypted_refresh_token"),
    tokenExpiresAt: timestamp("token_expires_at", { withTimezone: true }),
    connectedAt: timestamp("connected_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [uniqueIndex("linkedin_accounts_user_idx").on(t.userId)],
);

export const drafts = pgTable(
  "drafts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    content: text("content").notNull().default(""),
    media: jsonb("media").$type<MediaItem[]>(),
    visibility: postVisibility("visibility").notNull().default("PUBLIC"),
    pillar: text("pillar"),
    tags: jsonb("tags").$type<string[]>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [index("drafts_user_idx").on(t.userId)],
);

export const scheduledPosts = pgTable(
  "scheduled_posts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    draftId: uuid("draft_id").references(() => drafts.id, { onDelete: "set null" }),
    content: text("content").notNull(),
    media: jsonb("media").$type<MediaItem[]>(),
    visibility: postVisibility("visibility").notNull().default("PUBLIC"),
    publishAt: timestamp("publish_at", { withTimezone: true }).notNull(),
    timezone: text("timezone").notNull().default("UTC"),
    status: scheduledStatus("status").notNull().default("scheduled"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    publishedPostUrn: text("published_post_urn"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("scheduled_posts_user_idx").on(t.userId),
    index("scheduled_posts_due_idx").on(t.status, t.publishAt),
  ],
);

export const publishLog = pgTable(
  "publish_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    postUrn: text("post_urn").notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true }).notNull().defaultNow(),
    source: actionSource("source").notNull(),
    draftId: uuid("draft_id"),
    contentSnapshot: text("content_snapshot"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("publish_log_user_idx").on(t.userId)],
);

export const analyticsSnapshots = pgTable(
  "analytics_snapshots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Owner FK so Tier B org analytics stay per-user isolatable at the DB level.
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetType: analyticsTarget("target_type").notNull(),
    targetUrn: text("target_urn").notNull(),
    capturedAt: timestamp("captured_at", { withTimezone: true }).notNull().defaultNow(),
    metrics: jsonb("metrics").$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("analytics_snapshots_owner_idx").on(t.userId, t.targetType, t.targetUrn),
  ],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    source: actionSource("source").notNull(),
    paramsRedacted: jsonb("params_redacted").$type<Record<string, unknown>>(),
    result: text("result"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("audit_log_user_idx").on(t.userId)],
);

export const brandVoice = pgTable("brand_voice", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  tone: text("tone"),
  pillars: jsonb("pillars").$type<string[]>(),
  doWords: jsonb("do_words").$type<string[]>(),
  dontWords: jsonb("dont_words").$type<string[]>(),
  signatureCta: text("signature_cta"),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const templates = pgTable(
  "templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    body: text("body").notNull(),
    pillar: text("pillar"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [index("templates_user_idx").on(t.userId)],
);

// ── Inferred types ────────────────────────────────────────────────
export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type LinkedinAccount = typeof linkedinAccounts.$inferSelect;
export type NewLinkedinAccount = typeof linkedinAccounts.$inferInsert;
export type Draft = typeof drafts.$inferSelect;
export type ScheduledPost = typeof scheduledPosts.$inferSelect;
export type AuditLogEntry = typeof auditLog.$inferSelect;

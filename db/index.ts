/**
 * Neon + Drizzle database client (server-only).
 *
 * Uses the HTTP driver (`drizzle-orm/neon-http`): stateless per-query, lowest
 * latency, ideal for MCP tools and serverless route handlers. The HTTP driver
 * does NOT support interactive transactions; code paths needing BEGIN/COMMIT
 * (e.g. the cron publish claim) will use `drizzle-orm/neon-serverless` later.
 */
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import { getEnv } from "@/lib/env";
import * as schema from "./schema";

let dbInstance: NeonHttpDatabase<typeof schema> | null = null;

export function getDb(): NeonHttpDatabase<typeof schema> {
  if (dbInstance) return dbInstance;
  const url = getEnv().DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set (Neon Postgres connection string)");
  }
  const sql = neon(url);
  dbInstance = drizzle(sql, { schema });
  return dbInstance;
}

export { schema };

/**
 * Upstash Redis client (REST-based, runtime-portable), server-only.
 *
 * `Redis.fromEnv()` reads UPSTASH_REDIS_REST_URL/TOKEN, falling back to
 * KV_REST_API_URL/TOKEN (Vercel KV / Marketplace naming). Used for quota
 * counters and the cron publish lock — NOT for MCP transport.
 */
import { Redis } from "@upstash/redis";

let client: Redis | null = null;

export function getRedis(): Redis {
  if (client) return client;
  const hasUpstash =
    process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN;
  const hasKv = process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN;
  if (!hasUpstash && !hasKv) {
    throw new Error(
      "Redis not configured: set UPSTASH_REDIS_REST_URL/TOKEN or KV_REST_API_URL/TOKEN",
    );
  }
  client = Redis.fromEnv();
  return client;
}

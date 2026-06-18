/**
 * First-party daily request budget that Liaison itself tracks in Redis.
 *
 * This is OUR own soft counter for friendly near-limit warnings — it is NOT a
 * LinkedIn-reported metric. Returns null when Redis is unavailable so callers
 * can degrade gracefully (e.g. check_auth_status simply omits quota).
 */
import { getRedis } from "@/store/redis";

const DEFAULT_DAILY_BUDGET = Number(process.env.LIAISON_DAILY_BUDGET ?? 1000);
const PREFIX = "quota:";
const EXPIRE_SECONDS = 60 * 60 * 25; // a little over a day

export interface QuotaUsage {
  used: number;
  limit: number;
  remaining: number;
  resetsAt: string; // ISO; next UTC midnight
}

function dayKey(userId: string): string {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  return `${PREFIX}${userId}:${stamp}`;
}

function nextUtcMidnight(): string {
  const d = new Date();
  d.setUTCHours(24, 0, 0, 0);
  return d.toISOString();
}

export async function getQuotaUsage(userId: string): Promise<QuotaUsage | null> {
  try {
    const used = (await getRedis().get<number>(dayKey(userId))) ?? 0;
    return {
      used,
      limit: DEFAULT_DAILY_BUDGET,
      remaining: Math.max(0, DEFAULT_DAILY_BUDGET - used),
      resetsAt: nextUtcMidnight(),
    };
  } catch {
    return null;
  }
}

/** Increment today's counter and return the new value. */
export async function incrementQuota(userId: string): Promise<number> {
  const key = dayKey(userId);
  // Atomic incr + TTL refresh so a crash between the two can't orphan the key.
  const res = await getRedis()
    .pipeline()
    .incr(key)
    .expire(key, EXPIRE_SECONDS)
    .exec();
  return Number(res[0]);
}

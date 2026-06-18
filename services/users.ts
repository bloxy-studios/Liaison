/**
 * User identity service. Maps an auth-provider identity (WorkOS `sub`, or the
 * sentinel "self") to a durable Liaison user row. One identity across web + MCP.
 */
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users, type User } from "@/db/schema";

/** Idempotently resolve (or create) the user row for an auth-provider identity. */
export async function ensureUser(
  authProviderId: string,
  fields: { email?: string } = {},
): Promise<User> {
  const db = getDb();
  const inserted = await db
    .insert(users)
    .values({ authProviderId, email: fields.email })
    .onConflictDoNothing({ target: users.authProviderId })
    .returning();
  if (inserted.length > 0) return inserted[0];

  const [existing] = await db
    .select()
    .from(users)
    .where(eq(users.authProviderId, authProviderId));
  return existing;
}

export async function getUserByAuthProviderId(
  authProviderId: string,
): Promise<User | null> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(users)
    .where(eq(users.authProviderId, authProviderId));
  return row ?? null;
}

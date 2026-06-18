/**
 * LinkedIn account service. Owns persistence of the per-user LinkedIn
 * connection. Tokens are AES-256-GCM encrypted at rest; the ONLY identity field
 * stored is the person/organization URN (no names, emails, headlines).
 */
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { linkedinAccounts, type LinkedinAccount } from "@/db/schema";
import { encryptSecret, decryptSecret } from "@/auth/tokens";

export interface StoreLinkedInAccountInput {
  userId: string;
  personUrn: string;
  scopes: string;
  tier?: "member" | "organization";
  accessToken: string;
  refreshToken?: string;
  expiresAt?: Date | null;
}

export async function upsertLinkedInAccount(
  input: StoreLinkedInAccountInput,
): Promise<void> {
  const db = getDb();
  const values = {
    userId: input.userId,
    personUrn: input.personUrn,
    scopes: input.scopes,
    tier: input.tier ?? ("member" as const),
    encryptedToken: encryptSecret(input.accessToken),
    encryptedRefreshToken: input.refreshToken
      ? encryptSecret(input.refreshToken)
      : null,
    tokenExpiresAt: input.expiresAt ?? null,
  };
  await db
    .insert(linkedinAccounts)
    .values(values)
    .onConflictDoUpdate({
      target: linkedinAccounts.userId,
      set: {
        personUrn: values.personUrn,
        scopes: values.scopes,
        tier: values.tier,
        encryptedToken: values.encryptedToken,
        encryptedRefreshToken: values.encryptedRefreshToken,
        tokenExpiresAt: values.tokenExpiresAt,
      },
    });
}

export async function getLinkedInAccount(
  userId: string,
): Promise<LinkedinAccount | null> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(linkedinAccounts)
    .where(eq(linkedinAccounts.userId, userId));
  return row ?? null;
}

export interface DecryptedLinkedInToken {
  accessToken: string;
  personUrn: string;
  scopes: string;
  tier: "member" | "organization";
  expiresAt: Date | null;
  expired: boolean;
}

/** Fetch + decrypt the user's LinkedIn access token, with an expiry check. */
export async function getLinkedInToken(
  userId: string,
): Promise<DecryptedLinkedInToken | null> {
  const account = await getLinkedInAccount(userId);
  if (!account) return null;
  const expiresAt = account.tokenExpiresAt ? new Date(account.tokenExpiresAt) : null;
  return {
    accessToken: decryptSecret(account.encryptedToken),
    personUrn: account.personUrn,
    scopes: account.scopes,
    tier: account.tier,
    expiresAt,
    expired: expiresAt ? expiresAt.getTime() <= Date.now() : false,
  };
}

export async function deleteLinkedInAccount(userId: string): Promise<void> {
  const db = getDb();
  await db.delete(linkedinAccounts).where(eq(linkedinAccounts.userId, userId));
}

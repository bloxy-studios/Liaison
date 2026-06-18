/**
 * Identity service — shared by the MCP identity tools and the web /connect page.
 *
 * `getAuthStatus` answers "am I connected?" without calling LinkedIn.
 * `getMyProfile` fetches the live OpenID userinfo (fetch-and-return; nothing
 * beyond the URN is persisted). Personal engagement analytics are intentionally
 * absent — they are not available via the Consumer API (stated honestly).
 */
import { getEnv } from "@/lib/env";
import type { CallerIdentity } from "@/auth/mcp-auth";
import { ensureUser } from "@/services/users";
import { getLinkedInToken } from "@/services/accounts";
import { fetchUserInfo, type LinkedInUserInfo } from "@/linkedin/userinfo";
import { getQuotaUsage, type QuotaUsage } from "@/store/quota";

const ANALYTICS_NOTE =
  "Personal-profile impressions and follower analytics are not available via LinkedIn's Consumer API for this account type. Liaison's personal analytics are first-party (derived from your own publish log).";

export interface AuthStatus {
  deploymentMode: "self" | "hosted";
  connectedToLinkedIn: boolean;
  tier?: "member" | "organization";
  scopes: string[];
  tokenExpiresAt: string | null;
  tokenExpired: boolean;
  personUrn?: string;
  quota: QuotaUsage | null;
  connectUrl: string;
  notes: string[];
}

export async function getAuthStatus(caller: CallerIdentity): Promise<AuthStatus> {
  const env = getEnv();
  const user = await ensureUser(caller.authProviderId);
  const token = await getLinkedInToken(user.id);
  const quota = await getQuotaUsage(user.id);
  return {
    deploymentMode: caller.mode,
    connectedToLinkedIn: Boolean(token),
    tier: token?.tier,
    scopes: token ? token.scopes.split(" ").filter(Boolean) : [],
    tokenExpiresAt: token?.expiresAt ? token.expiresAt.toISOString() : null,
    tokenExpired: token?.expired ?? false,
    personUrn: token?.personUrn,
    quota,
    connectUrl: `${env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "")}/connect`,
    notes: [ANALYTICS_NOTE],
  };
}

export interface MyProfile {
  sub: string;
  personUrn: string;
  name?: string;
  givenName?: string;
  familyName?: string;
  picture?: string;
  locale?: string;
  email?: string;
  emailVerified?: boolean;
}

export async function getMyProfile(caller: CallerIdentity): Promise<MyProfile> {
  const env = getEnv();
  const appUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  const user = await ensureUser(caller.authProviderId);
  const token = await getLinkedInToken(user.id);
  if (!token) {
    throw new Error(`Connect your LinkedIn at ${appUrl}/connect, then try again.`);
  }
  if (token.expired) {
    throw new Error(
      `Your LinkedIn token has expired. Reconnect at ${appUrl}/connect, then try again.`,
    );
  }
  const info = await fetchUserInfo(token.accessToken);
  return mapUserInfo(info, token.personUrn);
}

function mapUserInfo(info: LinkedInUserInfo, personUrn: string): MyProfile {
  const locale =
    typeof info.locale === "string"
      ? info.locale
      : [info.locale?.language, info.locale?.country].filter(Boolean).join("-") ||
        undefined;
  return {
    sub: info.sub,
    personUrn,
    name: info.name,
    givenName: info.given_name,
    familyName: info.family_name,
    picture: info.picture,
    locale,
    email: info.email,
    emailVerified: info.email_verified,
  };
}

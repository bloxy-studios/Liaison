/**
 * LinkedIn OpenID Connect `userinfo` — the authenticated member's profile.
 *
 * GET https://api.linkedin.com/v2/userinfo (Bearer only; NO version headers).
 * `sub` is the stable member identity. email/email_verified are OPTIONAL and may
 * be absent even with the `email` scope. `locale` may be a string or an object.
 *
 * Compliance: fetch-and-return only. Persist nothing beyond the person URN.
 * Doc: https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/sign-in-with-linkedin-v2
 */
import { linkedInRequest } from "./client";

export interface LinkedInUserInfo {
  sub: string;
  name?: string;
  given_name?: string;
  family_name?: string;
  picture?: string;
  locale?: string | { country?: string; language?: string };
  email?: string;
  email_verified?: boolean;
}

export async function fetchUserInfo(accessToken: string): Promise<LinkedInUserInfo> {
  const { data } = await linkedInRequest<LinkedInUserInfo>({
    method: "GET",
    path: "/userinfo",
    base: "v2",
    accessToken,
  });
  return data;
}

/** Construct the member author URN from the OIDC `sub`. The ONLY identity we store. */
export function personUrnFromSub(sub: string): string {
  return `urn:li:person:${sub}`;
}

/** Extract the bare id from a person URN (urn:li:person:ABC → ABC). */
export function subFromPersonUrn(urn: string): string {
  const parts = urn.split(":");
  return parts[parts.length - 1] ?? urn;
}

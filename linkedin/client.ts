/**
 * The ONLY gateway to LinkedIn's REST surface. Tools/pages/services never call
 * `fetch` against LinkedIn directly — they go through here.
 *
 * Two bases:
 *  - "rest" → https://api.linkedin.com/rest/* (Posts API etc.). Requires the
 *    versioned headers `Linkedin-Version` (YYYYMM) + `X-Restli-Protocol-Version: 2.0.0`.
 *  - "v2"   → https://api.linkedin.com/v2/* (OpenID `userinfo`). Bearer only,
 *    NO version headers.
 *
 * Doc: https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/posts-api
 *      https://learn.microsoft.com/en-us/linkedin/marketing/versioning
 */
import { getEnv } from "@/lib/env";
import { linkedInErrorFromResponse, LinkedInError } from "./errors";

const REST_BASE = "https://api.linkedin.com/rest";
const V2_BASE = "https://api.linkedin.com/v2";
const RESTLI_VERSION = "2.0.0";

export interface LinkedInRequest {
  method: "GET" | "POST" | "PUT" | "DELETE";
  path: string; // e.g. "/posts" or "/userinfo"
  base?: "rest" | "v2"; // default "rest"
  accessToken: string;
  query?: Record<string, string | number | undefined>;
  body?: unknown; // serialized as JSON unless `rawBody` provided
  extraHeaders?: Record<string, string>;
}

export interface LinkedInResponse<T> {
  data: T;
  status: number;
  headers: Headers;
}

function buildUrl(base: "rest" | "v2", path: string, query?: LinkedInRequest["query"]): string {
  const root = base === "v2" ? V2_BASE : REST_BASE;
  const url = new URL(`${root}${path.startsWith("/") ? path : `/${path}`}`);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined) url.searchParams.set(k, String(v));
    }
  }
  return url.toString();
}

/** Perform a LinkedIn request, injecting the correct headers for the chosen base. */
export async function linkedInRequest<T = unknown>(
  req: LinkedInRequest,
): Promise<LinkedInResponse<T>> {
  const base = req.base ?? "rest";
  const headers: Record<string, string> = {
    Authorization: `Bearer ${req.accessToken}`,
    Accept: "application/json",
    ...req.extraHeaders,
  };
  if (base === "rest") {
    headers["Linkedin-Version"] = getEnv().LINKEDIN_API_VERSION;
    headers["X-Restli-Protocol-Version"] = RESTLI_VERSION;
  }
  let bodyInit: BodyInit | undefined;
  if (req.body !== undefined) {
    headers["Content-Type"] = "application/json";
    bodyInit = JSON.stringify(req.body);
  }

  let res: Response;
  try {
    res = await fetch(buildUrl(base, req.path, req.query), {
      method: req.method,
      headers,
      body: bodyInit,
    });
  } catch {
    throw new LinkedInError({
      status: 0,
      kind: "network",
      message: "Could not reach LinkedIn. Check connectivity and try again.",
    });
  }

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw linkedInErrorFromResponse(res.status, text, res.headers);
  }

  // Some endpoints (204) return no body.
  const text = await res.text();
  const data = text ? (JSON.parse(text) as T) : (undefined as T);
  return { data, status: res.status, headers: res.headers };
}

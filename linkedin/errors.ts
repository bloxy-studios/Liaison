/**
 * LinkedIn API error mapping. Translates HTTP responses into a typed error with
 * an honest, user-facing message. Never leaks tokens or raw stack traces.
 */
export type LinkedInErrorKind =
  | "reconnect" // 401 — token missing/expired/revoked
  | "scope" // 403 — insufficient scope or tier (e.g. org features not approved)
  | "validation" // 422 — field-level problem with the request
  | "rate_limit" // 429 — quota exceeded; back off
  | "linkedin" // other 4xx/5xx
  | "network"; // transport failure

export class LinkedInError extends Error {
  readonly status: number;
  readonly kind: LinkedInErrorKind;
  readonly serviceErrorCode?: string;
  readonly retryAfterSeconds?: number;

  constructor(args: {
    status: number;
    kind: LinkedInErrorKind;
    message: string;
    serviceErrorCode?: string;
    retryAfterSeconds?: number;
  }) {
    super(args.message);
    this.name = "LinkedInError";
    this.status = args.status;
    this.kind = args.kind;
    this.serviceErrorCode = args.serviceErrorCode;
    this.retryAfterSeconds = args.retryAfterSeconds;
  }
}

function kindForStatus(status: number): LinkedInErrorKind {
  if (status === 401) return "reconnect";
  if (status === 403) return "scope";
  if (status === 422) return "validation";
  if (status === 429) return "rate_limit";
  return "linkedin";
}

/** Build a LinkedInError from a non-OK Response and its already-read body text. */
export function linkedInErrorFromResponse(
  status: number,
  bodyText: string,
  headers?: Headers,
): LinkedInError {
  const kind = kindForStatus(status);
  let serviceErrorCode: string | undefined;
  let detail = bodyText?.slice(0, 500);
  try {
    const parsed = JSON.parse(bodyText) as {
      message?: string;
      serviceErrorCode?: number | string;
      code?: string;
    };
    if (parsed.message) detail = parsed.message;
    serviceErrorCode =
      parsed.code ??
      (parsed.serviceErrorCode != null ? String(parsed.serviceErrorCode) : undefined);
  } catch {
    // non-JSON body; keep truncated text
  }
  const retryAfter = headers?.get("retry-after");
  return new LinkedInError({
    status,
    kind,
    message: friendlyMessage(kind, detail),
    serviceErrorCode,
    retryAfterSeconds: retryAfter ? Number(retryAfter) || undefined : undefined,
  });
}

function friendlyMessage(kind: LinkedInErrorKind, detail?: string): string {
  switch (kind) {
    case "reconnect":
      return "Your LinkedIn connection is no longer valid. Reconnect LinkedIn and try again.";
    case "scope":
      return `LinkedIn denied this request — it requires a scope or account tier not available here. ${detail ?? ""}`.trim();
    case "validation":
      return `LinkedIn rejected the request as invalid: ${detail ?? "check the field values."}`;
    case "rate_limit":
      return "LinkedIn rate limit reached. Please wait and try again shortly.";
    case "network":
      return "Could not reach LinkedIn. Check connectivity and try again.";
    default:
      return `LinkedIn returned an error${detail ? `: ${detail}` : "."}`;
  }
}

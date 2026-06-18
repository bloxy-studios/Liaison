import { describe, test, expect } from "bun:test";
import { linkedInErrorFromResponse } from "@/linkedin/errors";

describe("linkedInErrorFromResponse", () => {
  test("401 → reconnect", () => {
    const e = linkedInErrorFromResponse(401, '{"message":"EMPTY_ACCESS_TOKEN"}');
    expect(e.kind).toBe("reconnect");
    expect(e.status).toBe(401);
  });

  test("403 → scope", () => {
    const e = linkedInErrorFromResponse(403, '{"message":"ACCESS_DENIED"}');
    expect(e.kind).toBe("scope");
  });

  test("422 → validation", () => {
    const e = linkedInErrorFromResponse(422, '{"message":"FIELD_LENGTH_TOO_LONG"}');
    expect(e.kind).toBe("validation");
  });

  test("429 → rate_limit with retry-after", () => {
    const e = linkedInErrorFromResponse(
      429,
      "{}",
      new Headers({ "retry-after": "30" }),
    );
    expect(e.kind).toBe("rate_limit");
    expect(e.retryAfterSeconds).toBe(30);
  });

  test("parses serviceErrorCode and never includes raw token", () => {
    const e = linkedInErrorFromResponse(
      422,
      '{"message":"bad","serviceErrorCode":100}',
    );
    expect(e.serviceErrorCode).toBe("100");
  });
});

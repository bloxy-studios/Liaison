import { describe, test, expect } from "bun:test";
import { personUrnFromSub, subFromPersonUrn } from "@/linkedin/userinfo";

describe("person URN helpers", () => {
  test("builds a person URN from sub", () => {
    expect(personUrnFromSub("ABC123")).toBe("urn:li:person:ABC123");
  });

  test("round-trips sub ↔ URN", () => {
    expect(subFromPersonUrn(personUrnFromSub("xyZ_9"))).toBe("xyZ_9");
  });
});

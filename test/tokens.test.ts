import "./_env";
import { describe, test, expect } from "bun:test";
import { encryptSecret, decryptSecret } from "@/auth/tokens";

describe("token crypto (AES-256-GCM)", () => {
  test("round-trips a secret", () => {
    const plaintext = "linkedin-access-token-xyz";
    const encrypted = encryptSecret(plaintext);
    expect(encrypted).not.toBe(plaintext);
    expect(decryptSecret(encrypted)).toBe(plaintext);
  });

  test("produces a different ciphertext each time (random IV)", () => {
    const a = encryptSecret("same");
    const b = encryptSecret("same");
    expect(a).not.toBe(b);
    expect(decryptSecret(a)).toBe("same");
    expect(decryptSecret(b)).toBe("same");
  });

  test("throws on tampered ciphertext (auth tag mismatch)", () => {
    const encrypted = encryptSecret("secret");
    const buf = Buffer.from(encrypted, "base64");
    buf[buf.length - 1] ^= 0xff; // flip a ciphertext bit
    expect(() => decryptSecret(buf.toString("base64"))).toThrow();
  });

  test("throws on truncated input", () => {
    expect(() => decryptSecret("AAAA")).toThrow();
  });
});

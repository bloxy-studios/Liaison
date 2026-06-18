/**
 * AES-256-GCM encryption for secrets at rest (LinkedIn tokens), server-only.
 *
 * Stored layout: base64( iv(12) ‖ authTag(16) ‖ ciphertext ).
 * A fresh random 12-byte IV is generated per encryption (never reused).
 * Uses node:crypto, which behaves identically on the Node and Bun runtimes.
 */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { getTokenEncryptionKey } from "@/lib/env";

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const TAG_BYTES = 16;

/** Encrypt a UTF-8 string. Returns base64(iv‖tag‖ciphertext). */
export function encryptSecret(plaintext: string): string {
  const key = getTokenEncryptionKey();
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, ciphertext]).toString("base64");
}

/**
 * Decrypt a value produced by {@link encryptSecret}.
 * Throws if the auth tag fails (tampered / wrong key) — callers should treat a
 * throw as "force reconnect", never as a recoverable empty value.
 */
export function decryptSecret(stored: string): string {
  const key = getTokenEncryptionKey();
  const buf = Buffer.from(stored, "base64");
  if (buf.length <= IV_BYTES + TAG_BYTES) {
    throw new Error("Ciphertext is malformed or truncated");
  }
  const iv = buf.subarray(0, IV_BYTES);
  const tag = buf.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
  const ciphertext = buf.subarray(IV_BYTES + TAG_BYTES);
  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString(
    "utf8",
  );
}

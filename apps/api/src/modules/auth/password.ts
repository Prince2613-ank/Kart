import crypto from "node:crypto";

const SCRYPT_KEYLEN = 64;

/** Hashes a password or client secret using per-secret random salt and Node scrypt. */
export function hashSecretValue(secret: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(secret, salt, SCRYPT_KEYLEN).toString("hex");
  return `${salt}:${derived}`;
}

/** Verifies a secret against stored salt:hash using constant-time comparison. */
export function verifySecretValue(secret: string, storedHash: string | null | undefined): boolean {
  if (!storedHash) {
    // Perform dummy scrypt to keep timing uniform when user has no password
    crypto.scryptSync(secret, "dummy_salt_timing_guard", SCRYPT_KEYLEN);
    return false;
  }
  const [salt, hashHex] = storedHash.split(":");
  if (!salt || !hashHex) return false;
  const candidate = crypto.scryptSync(secret, salt, SCRYPT_KEYLEN);
  const expected = Buffer.from(hashHex, "hex");
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

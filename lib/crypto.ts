import { createCipheriv, createDecipheriv, randomBytes, createHash } from "node:crypto";

/**
 * Authenticated encryption for Plaid access tokens at rest.
 *
 * A Plaid access token is a long-lived bearer credential: anyone holding one can
 * read that person's balances and full transaction history until the Item is
 * revoked. A database dump must therefore not be enough to use them, so the
 * tokens are encrypted with a key that lives only in the environment.
 *
 * AES-256-GCM rather than CBC because it authenticates as well as encrypts —
 * a tampered ciphertext fails to decrypt instead of yielding garbage that some
 * later code path might treat as a real token.
 */

const ALGO = "aes-256-gcm";
const IV_BYTES = 12; // 96-bit nonce, the size GCM is specified for
const VERSION = "v1";

let cachedKey: Buffer | null = null;

function key(): Buffer {
  if (cachedKey) return cachedKey;

  const raw = process.env.ENCRYPTION_KEY;
  if (!raw) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "ENCRYPTION_KEY is not set. It protects stored Plaid access tokens, which grant " +
          "ongoing read access to real bank accounts. Generate one with: openssl rand -base64 32",
      );
    }
    // Development only, and deliberately derived from a constant so a dev
    // database stays readable across restarts. Never reachable in production.
    cachedKey = createHash("sha256").update("walletlens-dev-encryption-key").digest();
    return cachedKey;
  }

  // Accept base64 or hex; normalise to exactly 32 bytes via SHA-256 so a
  // slightly-wrong-length key is a clear failure rather than a silent truncation.
  const decoded = Buffer.from(raw, "base64");
  if (decoded.length === 32) {
    cachedKey = decoded;
  } else {
    if (raw.length < 32) {
      throw new Error("ENCRYPTION_KEY must be at least 32 characters (or 32 raw bytes base64).");
    }
    cachedKey = createHash("sha256").update(raw).digest();
  }
  return cachedKey;
}

/** Returns `v1:<iv>:<authTag>:<ciphertext>`, all base64. */
export function encrypt(plaintext: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGO, key(), iv);
  const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString("base64"), tag.toString("base64"), enc.toString("base64")].join(":");
}

export function decrypt(payload: string): string {
  const parts = payload.split(":");
  if (parts.length !== 4 || parts[0] !== VERSION) {
    throw new Error("Stored token is not in the expected encrypted format.");
  }
  const [, ivB64, tagB64, dataB64] = parts;
  const decipher = createDecipheriv(ALGO, key(), Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64")),
    decipher.final(),
  ]).toString("utf8");
}

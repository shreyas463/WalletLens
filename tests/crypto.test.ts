import { describe, it, expect } from "vitest";
import { encrypt, decrypt } from "@/lib/crypto";

describe("token encryption", () => {
  // Deliberately NOT shaped like a real Plaid token. Secret scanners match the
  // `access-<env>-<uuid>` format, so a realistic-looking fixture gets reported
  // as a leaked credential on every push — a false positive that trains people
  // to ignore the alerts that matter.
  const token = "test-fixture-not-a-real-credential-0123456789";

  it("round-trips a Plaid access token", () => {
    expect(decrypt(encrypt(token))).toBe(token);
  });

  it("produces a different ciphertext every time", () => {
    // A fresh nonce per call, so identical tokens do not encrypt identically —
    // otherwise a database dump would reveal which users share a token value.
    const a = encrypt(token);
    const b = encrypt(token);
    expect(a).not.toBe(b);
    expect(decrypt(a)).toBe(decrypt(b));
  });

  it("never stores the plaintext inside the payload", () => {
    const payload = encrypt(token);
    expect(payload).not.toContain(token);
    expect(payload).not.toContain("not-a-real-credential");
  });

  it("is versioned and structured as v1:iv:tag:ciphertext", () => {
    const parts = encrypt(token).split(":");
    expect(parts).toHaveLength(4);
    expect(parts[0]).toBe("v1");
    expect(Buffer.from(parts[1], "base64")).toHaveLength(12);
    expect(Buffer.from(parts[2], "base64")).toHaveLength(16);
  });

  it("rejects a tampered ciphertext rather than returning garbage", () => {
    const parts = encrypt(token).split(":");
    const data = Buffer.from(parts[3], "base64");
    data[0] ^= 0xff; // flip a bit in the ciphertext
    parts[3] = data.toString("base64");
    expect(() => decrypt(parts.join(":"))).toThrow();
  });

  it("rejects a tampered auth tag", () => {
    const parts = encrypt(token).split(":");
    const tag = Buffer.from(parts[2], "base64");
    tag[0] ^= 0xff;
    parts[2] = tag.toString("base64");
    expect(() => decrypt(parts.join(":"))).toThrow();
  });

  it("rejects malformed and unversioned payloads", () => {
    expect(() => decrypt("not-encrypted")).toThrow(/expected encrypted format/);
    expect(() => decrypt("v2:a:b:c")).toThrow(/expected encrypted format/);
    expect(() => decrypt("")).toThrow();
  });

  it("handles empty and unicode payloads", () => {
    expect(decrypt(encrypt(""))).toBe("");
    expect(decrypt(encrypt("café ☕ 🏦"))).toBe("café ☕ 🏦");
  });
});

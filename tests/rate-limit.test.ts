import { describe, it, expect, beforeEach } from "vitest";
import { rateLimit, clientKey, __resetRateLimits } from "@/lib/rate-limit";

describe("rateLimit", () => {
  beforeEach(() => __resetRateLimits());

  const opts = { limit: 3, windowMs: 60_000 };

  it("allows requests up to the limit and reports remaining", () => {
    expect(rateLimit("a", opts, 0)).toMatchObject({ allowed: true, remaining: 2 });
    expect(rateLimit("a", opts, 1)).toMatchObject({ allowed: true, remaining: 1 });
    expect(rateLimit("a", opts, 2)).toMatchObject({ allowed: true, remaining: 0 });
  });

  it("blocks the request that exceeds the limit", () => {
    for (let i = 0; i < 3; i++) rateLimit("b", opts, i);
    const denied = rateLimit("b", opts, 3);
    expect(denied.allowed).toBe(false);
    expect(denied.remaining).toBe(0);
  });

  it("keeps blocking for the rest of the window", () => {
    for (let i = 0; i < 5; i++) rateLimit("c", opts, i);
    expect(rateLimit("c", opts, 59_999).allowed).toBe(false);
  });

  it("reports a retry delay that shrinks as the window elapses", () => {
    for (let i = 0; i < 4; i++) rateLimit("d", opts, 0);
    const early = rateLimit("d", opts, 1_000);
    const late = rateLimit("d", opts, 50_000);
    expect(early.retryAfterSeconds).toBeGreaterThan(late.retryAfterSeconds);
    // Never advertises 0 seconds while still denying — a client that slept 0
    // would hot-loop against the endpoint.
    expect(late.retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });

  it("opens a fresh window once the old one expires", () => {
    for (let i = 0; i < 5; i++) rateLimit("e", opts, 0);
    expect(rateLimit("e", opts, 59_999).allowed).toBe(false);
    expect(rateLimit("e", opts, 60_000)).toMatchObject({ allowed: true, remaining: 2 });
  });

  it("tracks keys independently, so one caller cannot lock out another", () => {
    for (let i = 0; i < 5; i++) rateLimit("victim", opts, i);
    expect(rateLimit("victim", opts, 6).allowed).toBe(false);
    expect(rateLimit("other", opts, 6).allowed).toBe(true);
  });
});

describe("clientKey", () => {
  const make = (headers: Record<string, string>) =>
    new Request("https://example.test/api/auth/login", { headers });

  it("uses the first hop of x-forwarded-for", () => {
    const key = clientKey(make({ "x-forwarded-for": "203.0.113.9, 70.41.3.18" }), "login");
    expect(key).toBe("login:203.0.113.9");
  });

  it("trims whitespace around the forwarded address", () => {
    expect(clientKey(make({ "x-forwarded-for": "  198.51.100.4 ,10.0.0.1" }), "login")).toBe(
      "login:198.51.100.4",
    );
  });

  it("falls back to x-real-ip, then to a constant", () => {
    expect(clientKey(make({ "x-real-ip": "192.0.2.7" }), "login")).toBe("login:192.0.2.7");
    expect(clientKey(make({}), "login")).toBe("login:unknown");
  });

  it("namespaces by tag so login and register have separate budgets", () => {
    const headers = { "x-forwarded-for": "203.0.113.9" };
    expect(clientKey(make(headers), "login")).not.toBe(clientKey(make(headers), "register"));
  });
});

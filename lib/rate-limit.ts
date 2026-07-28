/**
 * Fixed-window rate limiter, in process memory.
 *
 * Scope: this is a brute-force speed bump for the credential endpoints, not a
 * distributed quota. It resets on deploy and is per-instance, so behind more
 * than one server it multiplies by the instance count — good enough to make
 * online password guessing impractical, and the right shape to swap for Redis
 * later without touching the call sites.
 */

type Window = { count: number; resetAt: number };

const buckets = new Map<string, Window>();

// Bound the map so a flood of unique keys can't grow it without limit.
const MAX_KEYS = 10_000;

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
};

export function rateLimit(
  key: string,
  { limit, windowMs }: { limit: number; windowMs: number },
  now = Date.now(),
): RateLimitResult {
  const existing = buckets.get(key);

  if (!existing || now >= existing.resetAt) {
    if (buckets.size >= MAX_KEYS) sweep(now);
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: limit - 1, retryAfterSeconds: 0 };
  }

  existing.count += 1;

  if (existing.count > limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  return { allowed: true, remaining: limit - existing.count, retryAfterSeconds: 0 };
}

/** Drops expired windows; falls back to clearing if everything is still live. */
function sweep(now: number) {
  for (const [k, w] of buckets) {
    if (now >= w.resetAt) buckets.delete(k);
  }
  if (buckets.size >= MAX_KEYS) buckets.clear();
}

/**
 * Best-effort client identity. `x-forwarded-for` is client-controlled unless a
 * trusted proxy overwrites it, so this is a throttling key, never an
 * authorization input.
 */
export function clientKey(req: Request, tag: string): string {
  const fwd = req.headers.get("x-forwarded-for");
  const ip = fwd ? fwd.split(",")[0]!.trim() : (req.headers.get("x-real-ip") ?? "unknown");
  return `${tag}:${ip}`;
}

/** Test seam — resets module state between cases. */
export function __resetRateLimits() {
  buckets.clear();
}

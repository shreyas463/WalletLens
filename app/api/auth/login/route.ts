import { queryOne } from "@/lib/db";
import { verifyPassword, createSession } from "@/lib/auth";
import { ok, fail, route } from "@/lib/api";
import { rateLimit, clientKey } from "@/lib/rate-limit";

export const POST = route(async (req: Request) => {
  // Throttle before touching the database, so guessing costs an attacker the
  // full window rather than one bcrypt comparison per try.
  const limited = rateLimit(clientKey(req, "login"), { limit: 10, windowMs: 60_000 });
  if (!limited.allowed) {
    return fail(
      `Too many sign-in attempts. Try again in ${limited.retryAfterSeconds} seconds.`,
      429,
    );
  }

  const { email, password } = await req.json();
  if (typeof email !== "string" || typeof password !== "string")
    return fail("Email and password are required");

  const user = await queryOne<{ id: number; email: string; name: string; password_hash: string }>(
    "SELECT id, email, name, password_hash FROM users WHERE email = $1",
    [email.trim().toLowerCase()],
  );

  // Same message either way — don't leak which emails have accounts.
  if (!user || !(await verifyPassword(password, user.password_hash)))
    return fail("Incorrect email or password", 401);

  await createSession(user.id);
  return ok({ id: user.id, email: user.email, name: user.name });
});

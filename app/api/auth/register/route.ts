import { query, queryOne } from "@/lib/db";
import { hashPassword, createSession } from "@/lib/auth";
import { ok, fail, route } from "@/lib/api";
import { rateLimit, clientKey } from "@/lib/rate-limit";

export const POST = route(async (req: Request) => {
  // Registration is also an email-enumeration oracle (it 409s on a taken
  // address), so it gets the same throttle as sign-in.
  const limited = rateLimit(clientKey(req, "register"), { limit: 5, windowMs: 60_000 });
  if (!limited.allowed) {
    return fail(
      `Too many sign-up attempts. Try again in ${limited.retryAfterSeconds} seconds.`,
      429,
    );
  }

  const { email, password, name } = await req.json();

  if (typeof email !== "string" || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
    return fail("Enter a valid email address");
  if (typeof password !== "string" || password.length < 8)
    return fail("Password must be at least 8 characters");
  if (typeof name !== "string" || !name.trim())
    return fail("Enter your name");

  const normalized = email.trim().toLowerCase();
  const clash = await queryOne("SELECT id FROM users WHERE email = $1", [normalized]);
  if (clash) return fail("An account with that email already exists", 409);

  const hash = await hashPassword(password);
  const [user] = await query<{ id: number }>(
    "INSERT INTO users (email, password_hash, name) VALUES ($1,$2,$3) RETURNING id",
    [normalized, hash, name.trim()],
  );

  await createSession(user.id);
  return ok({ id: user.id, email: normalized, name: name.trim() }, 201);
});

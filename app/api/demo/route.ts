import { randomBytes } from "node:crypto";
import { query, queryOne } from "@/lib/db";
import { hashPassword, createSession } from "@/lib/auth";
import { connectInstitution } from "@/lib/connect";
import { ok, route } from "@/lib/api";

const DEMO_EMAIL = "demo@walletlens.app";

/**
 * One-click demo: signs you into a shared demo account with two banks already
 * linked and ~9 months of history. Resets its data each time so the tour always
 * starts from the same place.
 */
export const POST = route(async () => {
  let user = await queryOne<{ id: number }>("SELECT id FROM users WHERE email = $1", [DEMO_EMAIL]);

  if (!user) {
    // Random and immediately discarded: the demo account is reachable only
    // through this endpoint, so no one — including us — needs a password for
    // it, and a committed constant would let anyone sign in to it directly.
    const hash = await hashPassword(randomBytes(32).toString("hex"));
    [user] = await query<{ id: number }>(
      "INSERT INTO users (email, password_hash, name) VALUES ($1,$2,$3) RETURNING id",
      [DEMO_EMAIL, hash, "Demo User"],
    );
  } else {
    // Items cascade to accounts and transactions.
    await query("DELETE FROM items WHERE user_id = $1", [user.id]);
    await query("DELETE FROM subscriptions WHERE user_id = $1", [user.id]);
    await query("DELETE FROM paydays WHERE user_id = $1", [user.id]);
    await query("DELETE FROM notifications WHERE user_id = $1", [user.id]);
  }

  await connectInstitution(user.id, "ins_chase");
  await connectInstitution(user.id, "ins_amex");

  await createSession(user.id);
  return ok({ id: user.id, email: DEMO_EMAIL, name: "Demo User" });
});

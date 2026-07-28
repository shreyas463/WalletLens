import { query } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { syncInsights } from "@/lib/sync";
import { ok, fail, route } from "@/lib/api";

type Ctx = { params: Promise<{ id: string }> };

/** Unlinks an institution: accounts and transactions cascade, then insights are
 *  re-derived so subscriptions from that bank drop off. */
export const DELETE = route(async (_req: Request, ctx: Ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;

  const removed = await query<{ id: number }>(
    "DELETE FROM items WHERE id = $1 AND user_id = $2 RETURNING id",
    [Number(id), user.id],
  );
  if (!removed.length) return fail("Account not found", 404);

  // Detections whose transactions are gone would otherwise linger.
  await query(
    `DELETE FROM subscriptions s
      WHERE s.user_id = $1 AND s.source = 'detected'
        AND NOT EXISTS (SELECT 1 FROM transactions t WHERE t.user_id = $1
                         AND upper(t.merchant_name) = upper(s.merchant_name))`,
    [user.id],
  );
  await query(
    `DELETE FROM paydays p
      WHERE p.user_id = $1
        AND NOT EXISTS (SELECT 1 FROM transactions t WHERE t.user_id = $1
                         AND upper(t.merchant_name) = upper(p.source))`,
    [user.id],
  );
  await syncInsights(user.id);

  return ok({ ok: true });
});

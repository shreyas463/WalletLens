import { requireUser } from "@/lib/auth";
import { removeItem } from "@/lib/connect";
import { ok, fail, route } from "@/lib/api";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Unlinks a bank.
 *
 * The Item is revoked at Plaid as well as deleted here, so the stored access
 * token stops working against the user's bank rather than remaining live.
 * Accounts and transactions cascade, and insights are re-derived so detections
 * from that bank drop off.
 */
export const DELETE = route(async (_req: Request, ctx: Ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;

  const itemId = Number(id);
  if (!Number.isFinite(itemId)) return fail("Invalid account", 400);

  const removed = await removeItem(user.id, itemId);
  if (!removed) return fail("Account not found", 404);

  return ok({ ok: true });
});

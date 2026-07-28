import { query } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { syncInsights } from "@/lib/sync";
import { ok, fail, route } from "@/lib/api";

type Ctx = { params: Promise<{ id: string }> };

/** Recategorize a transaction. Passing null clears the override and falls back
 *  to the category the bank supplied. */
export const PATCH = route(async (req: Request, ctx: Ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const { category, applyToAll } = await req.json();

  if (category !== null && (typeof category !== "string" || !category.trim()))
    return fail("category must be a non-empty string or null");

  const value = category === null ? null : category.trim();

  const [tx] = await query<{ merchant_name: string | null; name: string }>(
    "SELECT merchant_name, name FROM transactions WHERE id = $1 AND user_id = $2",
    [Number(id), user.id],
  );
  if (!tx) return fail("Transaction not found", 404);

  if (applyToAll) {
    await query(
      `UPDATE transactions SET user_category = $1
        WHERE user_id = $2 AND COALESCE(merchant_name, name) = $3`,
      [value, user.id, tx.merchant_name ?? tx.name],
    );
  } else {
    await query("UPDATE transactions SET user_category = $1 WHERE id = $2 AND user_id = $3", [
      value, Number(id), user.id,
    ]);
  }

  await syncInsights(user.id);
  return ok({ ok: true });
});

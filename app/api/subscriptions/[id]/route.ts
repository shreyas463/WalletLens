import { query } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { ok, fail, route } from "@/lib/api";

type Ctx = { params: Promise<{ id: string }> };

const STATUSES = ["active", "ignored", "cancelled"];
const FREQS = ["weekly", "biweekly", "monthly", "quarterly", "yearly"];

export const PATCH = route(async (req: Request, ctx: Ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const body = await req.json();

  const sets: string[] = [];
  const params: unknown[] = [];
  const bind = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };

  if (body.status !== undefined) {
    if (!STATUSES.includes(body.status)) return fail(`status must be one of ${STATUSES.join(", ")}`);
    sets.push(`status = ${bind(body.status)}`);
  }
  if (body.amount !== undefined) {
    const amt = Number(body.amount);
    if (!Number.isFinite(amt) || amt <= 0) return fail("Enter an amount greater than zero");
    sets.push(`amount = ${bind(amt)}`);
  }
  if (body.frequency !== undefined) {
    if (!FREQS.includes(body.frequency)) return fail(`frequency must be one of ${FREQS.join(", ")}`);
    sets.push(`frequency = ${bind(body.frequency)}`);
  }
  if (body.category !== undefined) sets.push(`category = ${bind(String(body.category))}`);
  if (body.next_date !== undefined) sets.push(`next_date = ${bind(body.next_date)}::date`);

  if (!sets.length) return fail("Nothing to update");

  const idP = bind(Number(id));
  const userP = bind(user.id);
  const rows = await query(
    `UPDATE subscriptions SET ${sets.join(", ")} WHERE id = ${idP} AND user_id = ${userP} RETURNING id`,
    params,
  );
  if (!rows.length) return fail("Subscription not found", 404);

  return ok({ ok: true });
});

export const DELETE = route(async (_req: Request, ctx: Ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const rows = await query(
    "DELETE FROM subscriptions WHERE id = $1 AND user_id = $2 RETURNING id",
    [Number(id), user.id],
  );
  if (!rows.length) return fail("Subscription not found", 404);
  return ok({ ok: true });
});

import { requireUser } from "@/lib/auth";
import { summary, monthlyTotals, categoryBreakdown, upcoming } from "@/lib/insights";
import { query } from "@/lib/db";
import { ok, route } from "@/lib/api";

/** One round-trip for everything the dashboard renders. */
export const GET = route(async () => {
  const user = await requireUser();

  const [s, months, categories, up, recent, paydays] = await Promise.all([
    summary(user.id),
    monthlyTotals(user.id, 6),
    categoryBreakdown(user.id, 0),
    upcoming(user.id, 30),
    query(
      `SELECT t.id, to_char(t.date,'YYYY-MM-DD') AS date, t.name, t.merchant_name,
              t.amount::float8 AS amount, COALESCE(t.user_category, t.category) AS category,
              t.pending, a.name AS account_name, a.mask, i.logo_color
         FROM transactions t
         JOIN accounts a ON a.id = t.account_id
         JOIN items i ON i.id = a.item_id
        WHERE t.user_id = $1
        ORDER BY t.date DESC, t.id DESC LIMIT 8`,
      [user.id],
    ),
    query(
      `SELECT source, amount::float8 AS amount, frequency,
              to_char(last_date,'YYYY-MM-DD') AS last_date,
              to_char(next_date,'YYYY-MM-DD') AS next_date,
              confidence::float8 AS confidence
         FROM paydays WHERE user_id = $1 AND status = 'active'
         ORDER BY next_date`,
      [user.id],
    ),
  ]);

  return ok({ summary: s, months, categories, upcoming: up, recent, paydays });
});

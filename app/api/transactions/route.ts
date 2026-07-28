import { query } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { ok, route } from "@/lib/api";

export const GET = route(async (req: Request) => {
  const user = await requireUser();
  const url = new URL(req.url);

  const search = url.searchParams.get("search")?.trim() ?? "";
  const category = url.searchParams.get("category") ?? "";
  const accountId = url.searchParams.get("accountId") ?? "";
  const from = url.searchParams.get("from") ?? "";
  const to = url.searchParams.get("to") ?? "";
  const direction = url.searchParams.get("direction") ?? ""; // spending | income
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit") ?? 50), 1), 200);
  const offset = Math.max(Number(url.searchParams.get("offset") ?? 0), 0);

  const where: string[] = ["t.user_id = $1"];
  const params: unknown[] = [user.id];

  /** Appends a bound parameter and returns its placeholder. */
  const bind = (value: unknown) => {
    params.push(value);
    return `$${params.length}`;
  };

  if (search) {
    const p = bind(`%${search}%`);
    where.push(`(t.name ILIKE ${p} OR t.merchant_name ILIKE ${p})`);
  }
  if (category) where.push(`COALESCE(t.user_category, t.category) = ${bind(category)}`);
  if (accountId) where.push(`t.account_id = ${bind(Number(accountId))}`);
  if (from) where.push(`t.date >= ${bind(from)}::date`);
  if (to) where.push(`t.date <= ${bind(to)}::date`);
  if (direction === "spending") where.push("t.amount > 0");
  if (direction === "income") where.push("t.amount < 0");

  const whereSql = where.join(" AND ");
  const limitP = bind(limit);
  const offsetP = bind(offset);

  const rows = await query(
    `SELECT t.id, to_char(t.date,'YYYY-MM-DD') AS date, t.name, t.merchant_name,
            t.amount::float8 AS amount, t.category, t.user_category, t.pending,
            a.name AS account_name, a.mask, a.subtype, i.institution_name, i.logo_color
       FROM transactions t
       JOIN accounts a ON a.id = t.account_id
       JOIN items i ON i.id = a.item_id
      WHERE ${whereSql}
      ORDER BY t.date DESC, t.id DESC
      LIMIT ${limitP} OFFSET ${offsetP}`,
    params,
  );

  // Count and total run against the same filters, minus paging.
  const countParams = params.slice(0, params.length - 2);
  const [totals] = await query<{ total: number; spending: number; income: number }>(
    `SELECT COUNT(*)::int AS total,
            COALESCE(SUM(t.amount) FILTER (WHERE t.amount > 0),0)::float8 AS spending,
            COALESCE(-SUM(t.amount) FILTER (WHERE t.amount < 0),0)::float8 AS income
       FROM transactions t WHERE ${whereSql}`,
    countParams,
  );

  return ok({
    transactions: rows,
    total: totals?.total ?? 0,
    spendingTotal: totals?.spending ?? 0,
    incomeTotal: totals?.income ?? 0,
    limit,
    offset,
  });
});

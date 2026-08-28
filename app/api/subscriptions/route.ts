import { query, queryOne } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { advance, classifyKind, type Freq } from "@/lib/recurrence";
import { todayIso } from "@/lib/format";
import { ok, fail, route } from "@/lib/api";

const FREQS: Freq[] = ["weekly", "biweekly", "monthly", "quarterly", "yearly"];

export const GET = route(async (req: Request) => {
  const user = await requireUser();
  const status = new URL(req.url).searchParams.get("status") ?? "active";

  const subs = await query(
    `SELECT s.id, s.merchant_name, s.amount::float8 AS amount, s.frequency, s.category,
            s.kind,
            to_char(s.last_date,'YYYY-MM-DD') AS last_date,
            to_char(s.next_date,'YYYY-MM-DD') AS next_date,
            s.occurrences, s.confidence::float8 AS confidence, s.source, s.status,
            a.name AS account_name, a.mask, i.institution_name, i.logo_color,
            (s.amount * CASE s.frequency
               WHEN 'weekly' THEN 52 WHEN 'biweekly' THEN 26 WHEN 'monthly' THEN 12
               WHEN 'quarterly' THEN 4 ELSE 1 END)::float8 AS annual_cost
       FROM subscriptions s
       -- a.user_id = s.user_id is defence in depth: the write path validates
       -- ownership, and this guarantees a row that somehow points at a foreign
       -- account renders blank rather than leaking that account's details.
       LEFT JOIN accounts a ON a.id = s.account_id AND a.user_id = s.user_id
       LEFT JOIN items i ON i.id = a.item_id
      WHERE s.user_id = $1 ${status === "all" ? "" : "AND s.status = $2"}
      ORDER BY annual_cost DESC`,
    status === "all" ? [user.id] : [user.id, status],
  );

  return ok({ subscriptions: subs });
});

/** Manually mark something as a subscription the detector missed. */
export const POST = route(async (req: Request) => {
  const user = await requireUser();
  const { merchant_name, amount, frequency, category, next_date, account_id } = await req.json();

  if (typeof merchant_name !== "string" || !merchant_name.trim())
    return fail("Merchant name is required");
  const amt = Number(amount);
  if (!Number.isFinite(amt) || amt <= 0) return fail("Enter an amount greater than zero");
  if (!FREQS.includes(frequency)) return fail(`Frequency must be one of ${FREQS.join(", ")}`);

  const today = todayIso();
  const next = typeof next_date === "string" && next_date ? next_date : advance(today, frequency);

  // account_id arrives from the request body, so it must be proven to belong to
  // the caller. Without this the foreign key alone would accept ANY account row,
  // and the read path below joins that account back out — leaking another
  // user's account nickname, last-4 mask, and bank.
  let ownedAccountId: number | null = null;
  if (account_id !== undefined && account_id !== null && account_id !== "") {
    const id = Number(account_id);
    if (!Number.isFinite(id)) return fail("Invalid account");
    const owned = await queryOne<{ id: number }>(
      "SELECT id FROM accounts WHERE id = $1 AND user_id = $2",
      [id, user.id],
    );
    if (!owned) return fail("Account not found", 404);
    ownedAccountId = owned.id;
  }

  const existing = await query(
    "SELECT id FROM subscriptions WHERE user_id = $1 AND merchant_name = $2",
    [user.id, merchant_name.trim()],
  );
  if (existing.length) return fail("That subscription is already tracked", 409);

  const cat = category?.trim() || "Subscriptions";
  const [row] = await query(
    `INSERT INTO subscriptions
       (user_id, account_id, merchant_name, amount, frequency, category,
        last_date, next_date, occurrences, confidence, source, status, kind)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,1,1.0,'manual','active',$9)
     RETURNING id`,
    [user.id, ownedAccountId, merchant_name.trim(), amt, frequency, cat,
     today, next, classifyKind(cat)],
  );

  return ok({ id: row.id }, 201);
});

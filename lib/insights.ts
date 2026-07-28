import { query } from "./db";
import { advance, type Freq } from "./recurrence";

const SPEND_FILTER = `amount > 0 AND COALESCE(user_category, category) NOT IN ('Transfer','Credit Card Payment')`;

export type MonthPoint = { month: string; spent: number; earned: number };
export type CategorySlice = { category: string; total: number; count: number };

/** Spending and income by calendar month, oldest first. */
export async function monthlyTotals(userId: number, months = 6): Promise<MonthPoint[]> {
  return query<MonthPoint>(
    `SELECT to_char(date_trunc('month', date), 'YYYY-MM') AS month,
            COALESCE(SUM(amount) FILTER (WHERE ${SPEND_FILTER}), 0)::float8 AS spent,
            COALESCE(-SUM(amount) FILTER (WHERE COALESCE(user_category, category) = 'Income'), 0)::float8 AS earned
       FROM transactions
      WHERE user_id = $1
        AND date >= date_trunc('month', CURRENT_DATE) - make_interval(months => $2::int - 1)
      GROUP BY 1
      ORDER BY 1`,
    [userId, months],
  );
}

export async function categoryBreakdown(userId: number, monthOffset = 0): Promise<CategorySlice[]> {
  return query<CategorySlice>(
    `SELECT COALESCE(user_category, category) AS category,
            SUM(amount)::float8 AS total,
            COUNT(*)::int AS count
       FROM transactions
      WHERE user_id = $1
        AND ${SPEND_FILTER}
        AND date_trunc('month', date) = date_trunc('month', CURRENT_DATE) - make_interval(months => $2::int)
      GROUP BY 1
      ORDER BY 2 DESC`,
    [userId, monthOffset],
  );
}

export type Summary = {
  cash: number;
  savings: number;
  debt: number;
  netWorth: number;
  spentThisMonth: number;
  spentLastMonth: number;
  earnedThisMonth: number;
  subscriptionMonthly: number;
  subscriptionCount: number;
  billMonthly: number;
  billCount: number;
  accountCount: number;
};

/** Converts any billing cadence to an equivalent monthly amount. */
const MONTHLY_FACTOR = `CASE frequency
  WHEN 'weekly' THEN 52.0/12 WHEN 'biweekly' THEN 26.0/12
  WHEN 'monthly' THEN 1 WHEN 'quarterly' THEN 1.0/3
  WHEN 'yearly' THEN 1.0/12 ELSE 1 END`;

export async function summary(userId: number): Promise<Summary> {
  const [balances] = await query<{ cash: number; savings: number; debt: number; n: number }>(
    `SELECT COALESCE(SUM(current_balance) FILTER (WHERE subtype = 'checking'),0)::float8 AS cash,
            COALESCE(SUM(current_balance) FILTER (WHERE subtype = 'savings'),0)::float8 AS savings,
            COALESCE(SUM(current_balance) FILTER (WHERE type = 'credit'),0)::float8 AS debt,
            COUNT(*)::int AS n
       FROM accounts WHERE user_id = $1`,
    [userId],
  );

  const [spend] = await query<{ this_month: number; last_month: number; earned: number }>(
    `SELECT COALESCE(SUM(amount) FILTER (
              WHERE ${SPEND_FILTER} AND date_trunc('month', date) = date_trunc('month', CURRENT_DATE)),0)::float8 AS this_month,
            COALESCE(SUM(amount) FILTER (
              WHERE ${SPEND_FILTER} AND date_trunc('month', date) = date_trunc('month', CURRENT_DATE) - INTERVAL '1 month'),0)::float8 AS last_month,
            COALESCE(-SUM(amount) FILTER (
              WHERE COALESCE(user_category, category) = 'Income' AND date_trunc('month', date) = date_trunc('month', CURRENT_DATE)),0)::float8 AS earned
       FROM transactions WHERE user_id = $1`,
    [userId],
  );

  const [rec] = await query<{ sub_monthly: number; sub_n: number; bill_monthly: number; bill_n: number }>(
    `SELECT COALESCE(SUM(amount * ${MONTHLY_FACTOR}) FILTER (WHERE kind = 'subscription'),0)::float8 AS sub_monthly,
            COUNT(*) FILTER (WHERE kind = 'subscription')::int AS sub_n,
            COALESCE(SUM(amount * ${MONTHLY_FACTOR}) FILTER (WHERE kind = 'bill'),0)::float8 AS bill_monthly,
            COUNT(*) FILTER (WHERE kind = 'bill')::int AS bill_n
       FROM subscriptions WHERE user_id = $1 AND status = 'active'`,
    [userId],
  );

  return {
    cash: balances?.cash ?? 0,
    savings: balances?.savings ?? 0,
    debt: balances?.debt ?? 0,
    netWorth: (balances?.cash ?? 0) + (balances?.savings ?? 0) - (balances?.debt ?? 0),
    spentThisMonth: spend?.this_month ?? 0,
    spentLastMonth: spend?.last_month ?? 0,
    earnedThisMonth: spend?.earned ?? 0,
    subscriptionMonthly: Math.round((rec?.sub_monthly ?? 0) * 100) / 100,
    subscriptionCount: rec?.sub_n ?? 0,
    billMonthly: Math.round((rec?.bill_monthly ?? 0) * 100) / 100,
    billCount: rec?.bill_n ?? 0,
    accountCount: balances?.n ?? 0,
  };
}

export type UpcomingItem = {
  kind: "subscription" | "bill" | "income";
  name: string;
  amount: number;
  date: string;
  frequency: string;
  category: string;
};

/**
 * Merged forward calendar of money leaving and arriving over the next `days`.
 *
 * Each recurrence is projected forward through the whole window, not just to
 * its next date — over 30 days a biweekly paycheck lands twice and a weekly
 * charge four times, and a view that showed one of each would understate the
 * month badly.
 */
export async function upcoming(userId: number, days = 30): Promise<UpcomingItem[]> {
  const rows = await query<{
    kind: UpcomingItem["kind"];
    name: string;
    amount: number;
    next_date: string;
    frequency: Freq;
    category: string;
  }>(
    `SELECT kind, merchant_name AS name, amount::float8 AS amount,
            to_char(next_date,'YYYY-MM-DD') AS next_date, frequency, category
       FROM subscriptions
      WHERE user_id = $1 AND status = 'active'
     UNION ALL
     SELECT 'income', source, amount::float8,
            to_char(next_date,'YYYY-MM-DD'), frequency, 'Income'
       FROM paydays
      WHERE user_id = $1 AND status = 'active'`,
    [userId],
  );

  const today = new Date();
  const startIso = today.toISOString().slice(0, 10);
  const end = new Date(today.getTime() + days * 86_400_000).toISOString().slice(0, 10);

  const out: UpcomingItem[] = [];
  for (const r of rows) {
    let date = r.next_date;
    // Guard against a malformed frequency spinning forever.
    for (let i = 0; i < 60 && date <= end; i++) {
      if (date >= startIso) {
        out.push({
          kind: r.kind,
          name: r.name,
          amount: r.amount,
          date,
          frequency: r.frequency,
          category: r.category,
        });
      }
      date = advance(date, r.frequency);
    }
  }

  return out.sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);
}

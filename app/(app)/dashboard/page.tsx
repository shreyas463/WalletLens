import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { summary, monthlyTotals, categoryBreakdown, upcoming } from "@/lib/insights";
import { money, formatDay, relativeDay, FREQ_LABEL, formatMonthLong } from "@/lib/format";
import { StatTile } from "@/components/stat-tile";
import { MonthlyTrend, CategoryBars } from "@/components/charts";
import { Card, CardHeader, Badge, Avatar, EmptyState } from "@/components/ui";
import { IconArrowRight, IconBank, IconTrend } from "@/components/icons";
import { ConnectPrompt } from "@/components/connect-prompt";
import { plaidConfigured } from "@/lib/plaid";

export const metadata = { title: "Dashboard — WalletLens" };
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireUser();

  const [s, months, categories, up, recent, paydays] = await Promise.all([
    summary(user.id),
    monthlyTotals(user.id, 6),
    categoryBreakdown(user.id, 0),
    upcoming(user.id, 14),
    query<{
      id: number; date: string; name: string; merchant_name: string | null;
      amount: number; category: string; pending: boolean;
      account_name: string; mask: string; logo_color: string;
    }>(
      `SELECT t.id, to_char(t.date,'YYYY-MM-DD') AS date, t.name, t.merchant_name,
              t.amount::float8 AS amount, COALESCE(t.user_category, t.category) AS category,
              t.pending, a.name AS account_name, a.mask, i.logo_color
         FROM transactions t
         JOIN accounts a ON a.id = t.account_id
         JOIN items i ON i.id = a.item_id
        WHERE t.user_id = $1
        ORDER BY t.date DESC, t.id DESC LIMIT 6`,
      [user.id],
    ),
    query<{ source: string; amount: number; frequency: string; next_date: string }>(
      `SELECT source, amount::float8 AS amount, frequency,
              to_char(next_date,'YYYY-MM-DD') AS next_date
         FROM paydays WHERE user_id = $1 AND status = 'active' ORDER BY next_date LIMIT 1`,
      [user.id],
    ),
  ]);

  if (s.accountCount === 0) return <ConnectPrompt configured={plaidConfigured()} />;

  const spendDelta =
    s.spentLastMonth > 0
      ? ((s.spentThisMonth - s.spentLastMonth) / s.spentLastMonth) * 100
      : NaN;

  const thisMonth = new Date().toISOString().slice(0, 7);
  const payday = paydays[0];

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="Available cash"
          value={s.cash}
          hint={`Across ${s.accountCount} account${s.accountCount === 1 ? "" : "s"}`}
        />
        <StatTile
          label="Spent this month"
          value={s.spentThisMonth}
          delta={{ value: spendDelta, label: "vs last month", goodWhenNegative: true }}
          hint={`${money(s.spentLastMonth, { cents: false })} last month`}
        />
        <StatTile
          label="Subscriptions"
          value={`${money(s.subscriptionMonthly, { cents: false })}/mo`}
          hint={`${s.subscriptionCount} active · ${money(s.subscriptionMonthly * 12, { cents: false })} a year`}
        />
        <StatTile
          label="Net worth"
          value={s.netWorth}
          tone={s.netWorth >= 0 ? "neutral" : "negative"}
          hint={`${money(s.savings, { cents: false })} saved · ${money(s.debt, { cents: false })} owed`}
        />
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Spending and income"
            subtitle="Last 6 months"
            action={
              <Link
                href="/transactions"
                className="flex items-center gap-1 text-[13px] font-medium text-[var(--accent)] hover:underline"
              >
                All transactions <IconArrowRight size={14} />
              </Link>
            }
          />
          <MonthlyTrend data={months} />
        </Card>

        <Card>
          <CardHeader title="Where it went" subtitle={formatMonthLong(thisMonth)} />
          <CategoryBars data={categories} max={7} />
        </Card>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Recent transactions"
            action={
              <Link
                href="/transactions"
                className="flex items-center gap-1 text-[13px] font-medium text-[var(--accent)] hover:underline"
              >
                See all <IconArrowRight size={14} />
              </Link>
            }
          />
          <div className="divide-y">
            {recent.length === 0 ? (
              <EmptyState title="No transactions yet" body="Connect an account to pull in history." />
            ) : (
              recent.map((t) => (
                <div key={t.id} className="flex items-center gap-3 px-5 py-3">
                  <Avatar name={t.merchant_name ?? t.name} color={t.logo_color} size={36} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium">
                      {t.merchant_name ?? t.name}
                    </p>
                    <p className="truncate text-[12px] text-[var(--text-muted)]">
                      {formatDay(t.date)} · {t.category}
                      {t.pending ? " · Pending" : ""}
                    </p>
                  </div>
                  <span
                    className={
                      "tnum shrink-0 text-[13px] font-semibold " +
                      (t.amount < 0 ? "text-[var(--positive)]" : "text-[var(--text-primary)]")
                    }
                  >
                    {t.amount < 0 ? "+" : "−"}
                    {money(Math.abs(t.amount))}
                  </span>
                </div>
              ))
            )}
          </div>
        </Card>

        <div className="space-y-5">
          {payday ? (
            <Card>
              <CardHeader title="Next payday" />
              <div className="px-5 pb-5">
                <p className="tnum text-[24px] font-semibold leading-none text-[var(--positive)]">
                  +{money(payday.amount)}
                </p>
                <p className="mt-2 text-[13px] text-[var(--text-secondary)]">
                  {payday.source} · {relativeDay(payday.next_date)}
                </p>
                <p className="mt-1 text-[12px] text-[var(--text-muted)]">
                  {FREQ_LABEL[payday.frequency] ?? payday.frequency} · detected from your deposits
                </p>
              </div>
            </Card>
          ) : null}

          <Card>
            <CardHeader
              title="Coming up"
              subtitle="Next 14 days"
              action={
                <Link
                  href="/upcoming"
                  className="flex items-center gap-1 text-[13px] font-medium text-[var(--accent)] hover:underline"
                >
                  All <IconArrowRight size={14} />
                </Link>
              }
            />
            <div className="divide-y">
              {up.length === 0 ? (
                <EmptyState
                  icon={<IconTrend size={22} />}
                  title="Nothing scheduled"
                  body="No bills or subscriptions are due in the next two weeks."
                />
              ) : (
                up.slice(0, 6).map((u) => (
                  <div key={`${u.kind}-${u.name}-${u.date}`} className="flex items-center gap-3 px-5 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium">{u.name}</p>
                      <p className="text-[12px] text-[var(--text-muted)]">
                        {formatDay(u.date)} · {relativeDay(u.date)}
                      </p>
                    </div>
                    <span
                      className={
                        "tnum shrink-0 text-[13px] font-semibold " +
                        (u.kind === "income"
                          ? "text-[var(--positive)]"
                          : "text-[var(--text-primary)]")
                      }
                    >
                      {u.kind === "income" ? "+" : "−"}
                      {money(u.amount)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

import { requireUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { upcoming, summary } from "@/lib/insights";
import { money, formatDay, relativeDay, parseDay, todayIso, FREQ_LABEL } from "@/lib/format";
import { Card, CardHeader, Badge, Avatar, EmptyState } from "@/components/ui";
import { UpcomingSparkline } from "@/components/charts";
import { ConnectPrompt } from "@/components/connect-prompt";
import { plaidConfigured } from "@/lib/plaid";
import { IconCalendar } from "@/components/icons";

export const metadata = { title: "Upcoming — WalletLens" };
export const dynamic = "force-dynamic";

export default async function UpcomingPage() {
  const user = await requireUser();
  const [items, s] = await Promise.all([upcoming(user.id, 30), summary(user.id)]);

  if (s.accountCount === 0) return <ConnectPrompt configured={plaidConfigured()} />;

  const out = items.filter((i) => i.kind !== "income");
  const income = items.filter((i) => i.kind === "income");
  const totalOut = out.reduce((sum, i) => sum + i.amount, 0);
  const totalIn = income.reduce((sum, i) => sum + i.amount, 0);

  // Group by day so the list reads like a calendar rather than a flat feed.
  const byDay = new Map<string, typeof items>();
  for (const i of items) {
    const list = byDay.get(i.date);
    if (list) list.push(i);
    else byDay.set(i.date, [i]);
  }
  const days = [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0]));

  const runway = s.cash + totalIn - totalOut;

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <Tile
          label="Going out"
          value={totalOut}
          sub={`${out.length} payment${out.length === 1 ? "" : "s"}`}
          tone="neutral"
        />
        <Tile
          label="Coming in"
          value={totalIn}
          sub={`${income.length} deposit${income.length === 1 ? "" : "s"}`}
          tone="positive"
        />
        <Tile
          label="Cash after 30 days"
          value={runway}
          sub={`From ${money(s.cash, { cents: false })} today`}
          tone={runway < 0 ? "negative" : "neutral"}
        />
      </div>

      <Card>
        <CardHeader title="Next 30 days" subtitle="Every scheduled charge and deposit" />
        {/* The window start comes from here, not from the chart's own clock:
            it renders on the server and hydrates on the client, and the two
            need to agree on which day the calendar begins. */}
        <UpcomingSparkline items={items} start={todayIso()} />
      </Card>

      <Card>
        <CardHeader title="Schedule" />
        {days.length === 0 ? (
          <EmptyState
            icon={<IconCalendar size={22} />}
            title="Nothing scheduled"
            body="Once WalletLens has seen a few cycles of your recurring charges, they'll appear here."
          />
        ) : (
          <div className="divide-y">
            {days.map(([date, entries]) => {
              const dayOut = entries.filter((e) => e.kind !== "income")
                .reduce((sum, e) => sum + e.amount, 0);
              return (
                <div key={date} className="px-5 py-4">
                  <div className="mb-3 flex items-baseline justify-between">
                    <div className="flex items-baseline gap-2">
                      <p className="text-[13px] font-semibold">{formatDay(date)}</p>
                      <span className="text-[12px] text-[var(--text-muted)]">
                        {relativeDay(date)}
                      </span>
                      {isWeekend(date) ? (
                        <span className="text-[11px] text-[var(--text-muted)]">· weekend</span>
                      ) : null}
                    </div>
                    {dayOut > 0 ? (
                      <span className="tnum text-[12px] text-[var(--text-muted)]">
                        −{money(dayOut, { cents: false })}
                      </span>
                    ) : null}
                  </div>

                  <div className="space-y-2">
                    {entries.map((e) => (
                      <div key={`${e.kind}-${e.name}`} className="flex items-center gap-3">
                        <Avatar name={e.name} size={32} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <p className="truncate text-[13px] font-medium">{e.name}</p>
                            {e.kind === "income" ? (
                              <Badge tone="positive">Payday</Badge>
                            ) : e.kind === "bill" ? (
                              <Badge tone="warning">Bill</Badge>
                            ) : (
                              <Badge tone="accent">Subscription</Badge>
                            )}
                          </div>
                          <p className="text-[12px] text-[var(--text-muted)]">
                            {FREQ_LABEL[e.frequency] ?? e.frequency} · {e.category}
                          </p>
                        </div>
                        <span
                          className={
                            "tnum shrink-0 text-[13px] font-semibold " +
                            (e.kind === "income"
                              ? "text-[var(--positive)]"
                              : "text-[var(--text-primary)]")
                          }
                        >
                          {e.kind === "income" ? "+" : "−"}
                          {money(e.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}

function isWeekend(iso: string) {
  const d = parseDay(iso).getDay();
  return d === 0 || d === 6;
}

function Tile({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: number;
  sub: string;
  tone: "neutral" | "positive" | "negative";
}) {
  const color =
    tone === "positive" ? "text-[var(--positive)]"
    : tone === "negative" ? "text-[var(--negative)]"
    : "text-[var(--text-primary)]";
  return (
    <div className="rounded-2xl border bg-[var(--surface-1)] p-5 shadow-[var(--shadow)]">
      <p className="text-[13px] font-medium text-[var(--text-secondary)]">{label}</p>
      <p className={`tnum mt-2 text-[24px] font-semibold leading-none tracking-tight ${color}`}>
        {money(value, { cents: false })}
      </p>
      <p className="mt-2 text-[12px] text-[var(--text-muted)]">{sub}</p>
    </div>
  );
}

"use client";

import * as React from "react";
import { money, moneyShort, formatMonth, formatMonthLong, categoryColor } from "@/lib/format";

/**
 * Charts are hand-built from flex/SVG rather than a charting library: the specs
 * here (4px rounded data-ends anchored to the baseline, a 2px surface gap
 * between adjacent bars, selective direct labels, recessive gridlines) are
 * easier to hit exactly than to talk a library into, and the result has no
 * runtime measurement to go wrong.
 *
 * Series colors come from a categorical palette led by the two brand hues and
 * validated for colorblind separation and contrast on both surfaces. Spending
 * wears peach (slot 2) and income wears mint (slot 1) — that pair clears the
 * all-pairs floors in both modes, and it matches how the brand reads: mint for
 * money arriving, peach for money leaving.
 */

/** Rounds an axis maximum up to a readable step so gridlines land on round numbers. */
function niceMax(value: number, ticks = 4) {
  if (value <= 0) return ticks;
  const rough = value / ticks;
  const mag = 10 ** Math.floor(Math.log10(rough));
  const norm = rough / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  return step * ticks;
}

// ------------------------------------------------------------ monthly trend

export type MonthPoint = { month: string; spent: number; earned: number };

export function MonthlyTrend({ data }: { data: MonthPoint[] }) {
  const [hover, setHover] = React.useState<number | null>(null);

  if (!data.length) return <ChartEmpty label="No monthly history yet" />;

  const peak = Math.max(...data.flatMap((d) => [d.spent, d.earned]), 1);
  const max = niceMax(peak);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);

  return (
    <div className="px-5 pb-5">
      <div className="mb-3 flex items-center justify-end gap-4">
        <LegendItem color="var(--series-2)" label="Spent" />
        <LegendItem color="var(--series-1)" label="Income" />
      </div>

      <div className="flex gap-3">
        <div
          className="flex w-11 shrink-0 flex-col-reverse justify-between text-right text-[11px] text-[var(--text-muted)]"
          style={{ height: 200 }}
          aria-hidden="true"
        >
          {ticks.map((t) => (
            <span key={t} className="tnum leading-none">{moneyShort(t)}</span>
          ))}
        </div>

        <div className="min-w-0 flex-1">
          <div className="relative" style={{ height: 200 }}>
            {ticks.map((t) => (
              <div
                key={t}
                className="absolute inset-x-0 border-t"
                style={{ bottom: `${(t / max) * 100}%`, borderColor: "var(--grid)" }}
                aria-hidden="true"
              />
            ))}

            <div className="absolute inset-0 flex items-end">
              {data.map((d, i) => {
                const net = d.earned - d.spent;
                return (
                  <div
                    key={d.month}
                    className="group relative flex h-full flex-1 items-end justify-center gap-[2px] px-1"
                    onMouseEnter={() => setHover(i)}
                    onMouseLeave={() => setHover(null)}
                    onFocus={() => setHover(i)}
                    onBlur={() => setHover(null)}
                    tabIndex={0}
                    role="img"
                    aria-label={`${formatMonthLong(d.month)}: spent ${money(d.spent)}, income ${money(d.earned)}`}
                  >
                    {/* Full-height hit target: hovering anywhere in the column works. */}
                    <span className="absolute inset-0" aria-hidden="true" />
                    <Bar value={d.spent} max={max} color="var(--series-2)" dim={hover !== null && hover !== i} />
                    <Bar value={d.earned} max={max} color="var(--series-1)" dim={hover !== null && hover !== i} />

                    {hover === i ? (
                      <div className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 w-44 -translate-x-1/2">
                        <div className="rounded-xl border bg-[var(--surface-1)] px-3 py-2 shadow-[var(--shadow)]">
                          <p className="mb-1.5 text-[12px] font-semibold">{formatMonthLong(d.month)}</p>
                          <SwatchRow color="var(--series-2)" label="Spent" value={money(d.spent, { cents: false })} />
                          <SwatchRow color="var(--series-1)" label="Income" value={money(d.earned, { cents: false })} />
                          <div className="mt-1.5 border-t pt-1.5">
                            <SwatchRow
                              color={net >= 0 ? "var(--positive)" : "var(--negative)"}
                              label={net >= 0 ? "Saved" : "Overspent"}
                              value={money(Math.abs(net), { cents: false })}
                            />
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-2 flex border-t pt-2">
            {data.map((d, i) => (
              <span
                key={d.month}
                className={
                  "flex-1 text-center text-[11px] transition-colors " +
                  (hover === i ? "font-medium text-[var(--text-primary)]" : "text-[var(--text-muted)]")
                }
              >
                {formatMonth(d.month)}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function Bar({
  value,
  max,
  color,
  dim,
}: {
  value: number;
  max: number;
  color: string;
  dim?: boolean;
}) {
  const pct = Math.max((value / max) * 100, value > 0 ? 1.5 : 0);
  return (
    <div
      className="w-full max-w-[22px] rounded-t-[4px] transition-[opacity,height] duration-300"
      style={{ height: `${pct}%`, background: color, opacity: dim ? 0.45 : 1 }}
    />
  );
}

function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)]">
      <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />
      {label}
    </span>
  );
}

function SwatchRow({ color, label, value }: { color: string; label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 text-[12px]">
      <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
        <span className="h-2 w-2 rounded-full" style={{ background: color }} />
        {label}
      </span>
      <span className="tnum font-semibold text-[var(--text-primary)]">{value}</span>
    </div>
  );
}

// -------------------------------------------------------- category breakdown

export type CategorySlice = { category: string; total: number; count: number };

/**
 * Horizontal bars rather than a pie: with a dozen categories, angle comparison
 * fails and the labels have nowhere to go. Every row is directly labeled, so
 * identity never rests on color alone.
 */
export function CategoryBars({
  data,
  max = 8,
  onSelect,
}: {
  data: CategorySlice[];
  max?: number;
  onSelect?: (category: string) => void;
}) {
  const shown = data.slice(0, max);
  const rest = data.slice(max);
  const restTotal = rest.reduce((s, d) => s + d.total, 0);
  const rows =
    restTotal > 0
      ? [...shown, { category: "Other", total: restTotal, count: rest.reduce((s, d) => s + d.count, 0) }]
      : shown;

  const peak = Math.max(...rows.map((r) => r.total), 1);
  const grand = data.reduce((s, d) => s + d.total, 0);

  if (!data.length) return <ChartEmpty label="No spending recorded this month" />;

  return (
    <div className="space-y-3 px-5 pb-5">
      {rows.map((r) => {
        const pct = grand > 0 ? (r.total / grand) * 100 : 0;
        const inner = (
          <>
            <div className="mb-1 flex items-baseline justify-between gap-3">
              <span className="truncate text-[13px] font-medium text-[var(--text-primary)]">
                {r.category}
              </span>
              <span className="tnum shrink-0 text-[13px] text-[var(--text-secondary)]">
                {money(r.total, { cents: false })}
                <span className="ml-1.5 text-[var(--text-muted)]">{pct.toFixed(0)}%</span>
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
              <div
                className="h-full rounded-full transition-[width] duration-500"
                style={{
                  width: `${Math.max((r.total / peak) * 100, 2)}%`,
                  background: categoryColor(r.category),
                }}
              />
            </div>
          </>
        );

        return onSelect && r.category !== "Other" ? (
          <button
            key={r.category}
            onClick={() => onSelect(r.category)}
            className="block w-full cursor-pointer text-left"
            title={`See ${r.category} transactions`}
          >
            {inner}
          </button>
        ) : (
          <div key={r.category}>{inner}</div>
        );
      })}
    </div>
  );
}

// -------------------------------------------------------- 30-day forward view

/**
 * Money leaving (blue) and arriving (aqua) per day over the next 30 days.
 *
 * `start` is supplied by the server rather than read from the clock here. This
 * renders on the server and then hydrates on the client, and the two machines
 * are rarely in the same timezone — deriving the day buckets from a local
 * `new Date()` put them a day apart whenever the server's UTC date had already
 * rolled over, which both shifted every bar and tripped a hydration mismatch.
 * Stepping from a fixed ISO date in UTC gives both sides the same 30 keys.
 */
export function UpcomingSparkline({
  items,
  start,
  days = 30,
}: {
  items: { date: string; amount: number; kind: string }[];
  start: string;
  /** Must match the `days` passed to insights.upcoming(), whose window is
   *  today..today+days inclusive. Drawing a bar per day of that window rather
   *  than a fixed 30 keeps the chart and the "Going out" total describing the
   *  same period — at 30 buckets an item on the final day was summed into the
   *  totals above but had nowhere to be drawn. */
  days?: number;
}) {
  const [y, m, d] = start.split("-").map(Number);
  const buckets: { date: string; out: number; in: number }[] = [];

  for (let i = 0; i <= days; i++) {
    const day = new Date(Date.UTC(y, m - 1, d + i));
    buckets.push({ date: day.toISOString().slice(0, 10), out: 0, in: 0 });
  }

  for (const it of items) {
    const b = buckets.find((x) => x.date === it.date);
    if (!b) continue;
    if (it.kind === "income") b.in += it.amount;
    else b.out += it.amount;
  }

  const peak = Math.max(...buckets.map((b) => Math.max(b.out, b.in)), 1);
  const hasAny = buckets.some((b) => b.out > 0 || b.in > 0);

  return (
    <div className="px-5 pb-5">
      <div className="mb-3 flex items-center gap-4">
        <LegendItem color="var(--series-2)" label="Going out" />
        <LegendItem color="var(--series-1)" label="Coming in" />
      </div>
      <div className="flex h-24 items-end gap-[3px]">
        {buckets.map((b) => {
          const isIncome = b.in > b.out;
          const v = Math.max(b.out, b.in);
          const h = v > 0 ? Math.max((v / peak) * 100, 8) : 0;
          return (
            <div
              key={b.date}
              className="group relative h-full flex-1"
              title={v > 0 ? `${b.date}: ${isIncome ? "+" : "−"}${money(v)}` : `${b.date}: nothing scheduled`}
            >
              <div
                className="absolute bottom-0 w-full rounded-t-[3px] transition-opacity group-hover:opacity-75"
                style={{
                  height: v === 0 ? 3 : `${h}%`,
                  background: v === 0 ? "var(--surface-2)" : isIncome ? "var(--series-1)" : "var(--series-2)",
                }}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex justify-between text-[11px] text-[var(--text-muted)]">
        <span>Today</span>
        <span>{hasAny ? `${days} days out` : "Nothing scheduled"}</span>
      </div>
    </div>
  );
}

function ChartEmpty({ label }: { label: string }) {
  return (
    <div className="flex h-[200px] items-center justify-center text-[13px] text-[var(--text-muted)]">
      {label}
    </div>
  );
}

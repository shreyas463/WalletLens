import { IconWallet, IconHome, IconList, IconRepeat, IconCalendar, IconBank } from "./icons";

/**
 * A static, non-interactive rendering of the dashboard, for the landing page.
 *
 * The product is a visual one, so the page should show it rather than describe
 * it. This is built from real markup against the same design tokens instead of
 * a screenshot: it stays sharp at any density, it themes with the rest of the
 * page, and it cannot go stale the way an exported PNG does.
 *
 * Entirely decorative — aria-hidden, no focusable elements, so screen readers
 * get the surrounding copy instead of a pile of meaningless numbers.
 */

const TILES = [
  { label: "Available cash", value: "$1,855", sub: "Across 4 accounts" },
  { label: "Spent this month", value: "$6,034", sub: "↓ 16% vs last month", tone: "positive" },
  { label: "Subscriptions", value: "$194/mo", sub: "9 active · $2,327 a year" },
  { label: "Net worth", value: "$15,629", sub: "$16,749 saved · $2,974 owed" },
];

// Paired spend/income heights as percentages, shaped like real months.
const MONTHS = [
  { label: "Feb", spent: 62, earned: 54 },
  { label: "Mar", spent: 68, earned: 54 },
  { label: "Apr", spent: 88, earned: 54 },
  { label: "May", spent: 76, earned: 54 },
  { label: "Jun", spent: 80, earned: 84 },
  { label: "Jul", spent: 66, earned: 54 },
];

const CATEGORIES = [
  { name: "Rent", amount: "$1,800", pct: 30, series: "var(--series-1)" },
  { name: "Groceries", amount: "$1,601", pct: 27, series: "var(--series-2)" },
  { name: "Shopping", amount: "$766", pct: 13, series: "var(--series-4)" },
  { name: "Dining", amount: "$669", pct: 11, series: "var(--series-3)" },
  { name: "Transport", amount: "$440", pct: 7, series: "var(--series-5)" },
  { name: "Utilities", amount: "$202", pct: 3, series: "var(--series-6)" },
];

const NAV = [
  { Icon: IconHome, label: "Dashboard", active: true },
  { Icon: IconList, label: "Transactions" },
  { Icon: IconRepeat, label: "Subscriptions" },
  { Icon: IconCalendar, label: "Upcoming" },
  { Icon: IconBank, label: "Accounts" },
];

export function ProductPreview() {
  return (
    <div
      aria-hidden="true"
      className="overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--surface-1)] shadow-2xl sm:rounded-2xl"
    >
      {/* Window chrome — grounds the screenshot as a real application. */}
      <div className="flex items-center gap-2 border-b bg-[var(--surface-2)] px-3 py-2.5 sm:px-4">
        <span className="flex gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[var(--border-strong)]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[var(--border-strong)]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[var(--border-strong)]" />
        </span>
        <span className="mx-auto hidden rounded-md bg-[var(--surface-1)] px-3 py-1 text-[10px] text-[var(--text-muted)] sm:block">
          walletlens.app/dashboard
        </span>
      </div>

      <div className="flex">
        {/* Sidebar is hidden below sm: at phone width it would crush the charts. */}
        <aside className="hidden w-40 shrink-0 border-r bg-[var(--surface-1)] p-3 sm:block">
          <div className="mb-4 flex items-center gap-2 px-1">
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[var(--accent)] text-[var(--on-accent)]">
              <IconWallet size={13} />
            </span>
            <span className="text-[11px] font-semibold">WalletLens</span>
          </div>
          <div className="space-y-0.5">
            {NAV.map(({ Icon, label, active }) => (
              <div
                key={label}
                className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-[10px] ${
                  active
                    ? "bg-[var(--accent-soft)] font-medium text-[var(--accent-ink)]"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                <Icon size={13} />
                {label}
              </div>
            ))}
          </div>
        </aside>

        <div className="min-w-0 flex-1 space-y-3 p-3 sm:p-4">
          <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
            {TILES.map((t) => (
              <div key={t.label} className="rounded-lg border bg-[var(--surface-1)] p-2.5 sm:p-3">
                <p className="truncate text-[8px] font-medium uppercase tracking-[0.06em] text-[var(--text-muted)] sm:text-[9px]">
                  {t.label}
                </p>
                <p className="figure mt-1 text-[15px] leading-none sm:text-[18px]">{t.value}</p>
                <p
                  className={`mt-1.5 truncate text-[8px] sm:text-[9px] ${
                    t.tone === "positive" ? "text-[var(--positive)]" : "text-[var(--text-muted)]"
                  }`}
                >
                  {t.sub}
                </p>
              </div>
            ))}
          </div>

          <div className="grid gap-3 lg:grid-cols-[1.55fr_1fr]">
            <div className="rounded-lg border bg-[var(--surface-1)] p-3">
              <div className="mb-3 flex items-center justify-between">
                <p className="text-[10px] font-semibold sm:text-[11px]">Spending and income</p>
                <span className="flex items-center gap-2.5">
                  <Legend color="var(--series-2)" label="Spent" />
                  <Legend color="var(--series-1)" label="Income" />
                </span>
              </div>
              {/* items-stretch, not items-end: the columns must fill the row's
                  height or the bars' percentage heights have no definite
                  container to resolve against and collapse to nothing. The
                  baseline is established by items-end on the bar row instead. */}
              <div className="flex h-24 items-stretch gap-2 sm:h-28">
                {MONTHS.map((m) => (
                  <div key={m.label} className="flex h-full flex-1 flex-col items-center gap-1.5">
                    <div className="flex w-full min-h-0 flex-1 items-end justify-center gap-[4px]">
                      <Bar height={m.spent} color="var(--series-2)" />
                      <Bar height={m.earned} color="var(--series-1)" />
                    </div>
                    <span className="shrink-0 text-[7px] text-[var(--text-muted)] sm:text-[8px]">
                      {m.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-lg border bg-[var(--surface-1)] p-3">
              <p className="mb-2.5 text-[10px] font-semibold sm:text-[11px]">Where it went</p>
              <div className="space-y-2">
                {CATEGORIES.map((c) => (
                  <div key={c.name}>
                    <div className="flex items-baseline justify-between text-[8px] sm:text-[9px]">
                      <span className="text-[var(--text-secondary)]">{c.name}</span>
                      <span className="tnum text-[var(--text-primary)]">{c.amount}</span>
                    </div>
                    <div className="mt-1 h-[3px] overflow-hidden rounded-full bg-[var(--surface-2)]">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${c.pct}%`, background: c.series }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Bar({ height, color }: { height: number; color: string }) {
  return (
    <div
      className="w-full max-w-[13px] rounded-t-[2px]"
      style={{ height: `${height}%`, background: color }}
    />
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1 text-[7px] text-[var(--text-secondary)] sm:text-[8px]">
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />
      {label}
    </span>
  );
}

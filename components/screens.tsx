import { IconHome, IconList, IconRepeat, IconCalendar, IconBank } from "./icons";

/**
 * Static renderings of the app's screens, for the landing page gallery.
 *
 * Built from real markup against the same design tokens rather than exported
 * screenshots: they stay sharp at any density, follow the theme toggle, and
 * cannot drift out of date the way a PNG does.
 *
 * The dense figures are decorative, so each screen's body is aria-hidden and
 * the gallery announces the screen's caption instead — a screen reader gets
 * "Dashboard: balances, spending, and where the money went" rather than a
 * hundred meaningless numbers.
 */

const NAV = [
  { Icon: IconHome, label: "Dashboard" },
  { Icon: IconList, label: "Transactions" },
  { Icon: IconRepeat, label: "Subscriptions" },
  { Icon: IconCalendar, label: "Upcoming" },
  { Icon: IconBank, label: "Accounts" },
];

/** Window chrome + sidebar. Every screen shares it so only the content changes. */
function Frame({ active, children }: { active: string; children: React.ReactNode }) {
  return (
    // h-full + flex column: the gallery stretches every panel to the tallest
    // screen, so without this a shorter frame kept its natural height and left
    // a band of bare page below it. Now every frame fills its panel exactly.
    //
    // w-full is load-bearing too — the panel is a flex row, so without it the
    // frame sizes to its content and screens with narrower content (Accounts)
    // render as a narrower window than the rest.
    <div className="flex h-full w-full flex-col overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--surface-1)] shadow-2xl sm:rounded-2xl">
      <div className="flex items-center gap-2 border-b bg-[var(--surface-2)] px-3 py-2.5 sm:px-4">
        <span className="flex gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[var(--border-strong)]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[var(--border-strong)]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[var(--border-strong)]" />
        </span>
        <span className="mx-auto hidden rounded-md bg-[var(--surface-1)] px-3 py-1 text-[10px] text-[var(--text-muted)] sm:block">
          walletlens.app/{active.toLowerCase()}
        </span>
      </div>

      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-40 shrink-0 border-r bg-[var(--surface-1)] p-3 sm:block">
          <div className="mb-4 flex items-center px-1 py-1">
            <span className="text-[11px] font-semibold tracking-[-0.02em]">WalletLens</span>
          </div>
          <div className="space-y-0.5">
            {NAV.map(({ Icon, label }) => (
              <div
                key={label}
                className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-[10px] ${
                  label === active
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

        {/* A flex column, so each screen can mark its main block `flex-1` and
            absorb the leftover height. Without that the shorter screens ended
            in a band of blank card. */}
        <div className="flex min-h-[19rem] min-w-0 flex-1 flex-col gap-3 p-3 sm:min-h-[21rem] sm:p-4">
          {children}
        </div>
      </div>
    </div>
  );
}

function Tile({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub: string;
  tone?: "positive" | "negative";
}) {
  const color =
    tone === "positive"
      ? "text-[var(--positive)]"
      : tone === "negative"
        ? "text-[var(--negative)]"
        : "text-[var(--text-muted)]";
  return (
    <div className="rounded-lg border bg-[var(--surface-1)] p-2.5 sm:p-3">
      <p className="truncate text-[8px] font-medium uppercase tracking-[0.06em] text-[var(--text-muted)] sm:text-[9px]">
        {label}
      </p>
      <p className="figure mt-1 text-[15px] leading-none sm:text-[18px]">{value}</p>
      <p className={`mt-1.5 truncate text-[8px] sm:text-[9px] ${color}`}>{sub}</p>
    </div>
  );
}

function Panel({
  title,
  right,
  fill,
  children,
}: {
  title: string;
  right?: React.ReactNode;
  /** Stretch to the available height and let the body take the slack. */
  fill?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={`rounded-lg border bg-[var(--surface-1)] p-3 ${fill ? "flex h-full flex-col" : ""}`}>
      <div className="mb-2.5 flex items-center justify-between">
        <p className="text-[10px] font-semibold sm:text-[11px]">{title}</p>
        {right}
      </div>
      {fill ? <div className="flex min-h-0 flex-1 flex-col">{children}</div> : children}
    </div>
  );
}

function Avatar({ initials, color }: { initials: string; color: string }) {
  return (
    <span
      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[8px] font-semibold"
      style={{
        background: `color-mix(in srgb, ${color} 16%, transparent)`,
        color: `color-mix(in srgb, ${color} 55%, var(--text-primary))`,
      }}
    >
      {initials}
    </span>
  );
}

// ---------------------------------------------------------------- dashboard --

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

export function DashboardScreen() {
  return (
    <Frame active="Dashboard">
      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        <Tile label="Available cash" value="$1,855" sub="Across 4 accounts" />
        <Tile label="Spent this month" value="$6,034" sub="↓ 16% vs last month" tone="positive" />
        <Tile label="Subscriptions" value="$194/mo" sub="9 active · $2,327 a year" />
        <Tile label="Net worth" value="$15,629" sub="$16,749 saved · $2,974 owed" />
      </div>

      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[1.55fr_1fr]">
        <Panel
          title="Spending and income"
          fill
          right={
            <span className="flex items-center gap-2.5">
              <Legend color="var(--series-2)" label="Spent" />
              <Legend color="var(--series-1)" label="Income" />
            </span>
          }
        >
          {/* items-stretch, not items-end: with items-end the columns shrink to
              content height and the bars' percentage heights have no definite
              container to resolve against, so every bar collapses. */}
          <div className="flex min-h-[6rem] flex-1 items-stretch gap-2">
            {MONTHS.map((m) => (
              <div key={m.label} className="flex h-full flex-1 flex-col items-center gap-1.5">
                <div className="flex min-h-0 w-full flex-1 items-end justify-center gap-[4px]">
                  <Bar height={m.spent} color="var(--series-2)" />
                  <Bar height={m.earned} color="var(--series-1)" />
                </div>
                <span className="shrink-0 text-[7px] text-[var(--text-muted)] sm:text-[8px]">
                  {m.label}
                </span>
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="Where it went" fill>
          {/* justify-between spreads the rows over whatever height is left, so
              the panel reads as filled rather than top-weighted. */}
          <div className="flex flex-1 flex-col justify-between gap-2">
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
        </Panel>
      </div>
    </Frame>
  );
}

// ------------------------------------------------------------- transactions --

const DAYS = [
  {
    date: "Today",
    total: "−$59",
    rows: [
      { m: "Starbucks", i: "S", c: "var(--series-3)", cat: "Dining", amt: "−$17.78", acct: "Rewards Card ••6165" },
      { m: "Shake Shack", i: "SS", c: "var(--series-3)", cat: "Dining", amt: "−$40.96", acct: "Blue Cash ••8200" },
    ],
  },
  {
    date: "Yesterday",
    total: "−$152",
    rows: [
      { m: "Uniqlo", i: "U", c: "var(--series-4)", cat: "Shopping", amt: "−$92.07", acct: "Blue Cash ••8200" },
      { m: "Halal Guys", i: "HG", c: "var(--series-3)", cat: "Dining", amt: "−$17.84", acct: "Rewards Card ••6165" },
      { m: "Whole Foods", i: "WF", c: "var(--series-2)", cat: "Groceries", amt: "−$42.31", acct: "Everyday ••8774" },
    ],
  },
  {
    date: "Jul 26, 2026",
    total: "−$28",
    rows: [
      { m: "Netflix", i: "N", c: "var(--series-7)", cat: "Subscriptions", amt: "−$22.99", acct: "Rewards Card ••6165" },
    ],
  },
];

export function TransactionsScreen() {
  return (
    <Frame active="Transactions">
      <div className="rounded-lg border bg-[var(--surface-1)] p-3">
        <div className="flex items-center gap-2">
          <div className="flex-1 rounded-md border bg-[var(--surface-2)] px-2 py-1.5 text-[9px] text-[var(--text-muted)]">
            Search merchants
          </div>
          <div className="hidden rounded-md border px-2 py-1.5 text-[9px] text-[var(--text-secondary)] sm:block">
            All categories
          </div>
          <div className="hidden rounded-md border px-2 py-1.5 text-[9px] text-[var(--text-secondary)] sm:block">
            All accounts
          </div>
        </div>
        <p className="mt-2 text-[8px] text-[var(--text-muted)] sm:text-[9px]">
          <span className="tnum font-medium text-[var(--text-primary)]">1,129</span> transactions ·
          Out <span className="tnum">$65,932</span> · In{" "}
          <span className="tnum text-[var(--positive)]">$53,021</span>
        </p>
      </div>

      <div className="min-h-0 flex-1 overflow-hidden rounded-lg border bg-[var(--surface-1)]">
        {DAYS.map((d) => (
          <section key={d.date}>
            <header className="flex items-baseline justify-between border-y bg-[var(--surface-2)]/60 px-3 py-1.5">
              <span className="text-[8px] font-semibold text-[var(--text-secondary)] sm:text-[9px]">
                {d.date}
              </span>
              <span className="tnum text-[8px] text-[var(--text-muted)] sm:text-[9px]">
                {d.total}
              </span>
            </header>
            <div className="divide-y">
              {d.rows.map((r) => (
                <div key={r.m} className="flex items-center gap-2 px-3 py-2">
                  <Avatar initials={r.i} color={r.c} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[9px] font-medium sm:text-[10px]">{r.m}</p>
                    <p className="truncate text-[8px] text-[var(--text-muted)]">{r.acct}</p>
                  </div>
                  <span className="hidden shrink-0 rounded-full border px-1.5 py-0.5 text-[7px] text-[var(--text-secondary)] sm:inline">
                    {r.cat}
                  </span>
                  <span className="tnum shrink-0 text-[9px] font-medium sm:text-[10px]">
                    {r.amt}
                  </span>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </Frame>
  );
}

// ------------------------------------------------------------ subscriptions --

const SUBS = [
  { m: "Adobe Creative Cloud", i: "AC", c: "var(--series-5)", freq: "Monthly · Software", amt: "$59.99", yr: "$720/yr", next: "Next Aug 6" },
  { m: "Planet Fitness", i: "PF", c: "var(--series-1)", freq: "Monthly · Health", amt: "$24.99", yr: "$300/yr", next: "Next Aug 18" },
  { m: "Netflix", i: "N", c: "var(--series-4)", freq: "Monthly · Streaming", amt: "$22.99", yr: "$276/yr", next: "Next Aug 15" },
  { m: "Spotify", i: "S", c: "var(--series-1)", freq: "Monthly · Music", amt: "$11.99", yr: "$144/yr", next: "Next Aug 9" },
];

export function SubscriptionsScreen() {
  return (
    <Frame active="Subscriptions">
      <div className="flex items-center gap-3 rounded-lg bg-[var(--accent-soft)] px-3 py-2.5">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-[var(--on-accent)]">
          <IconRepeat size={14} />
        </span>
        <div className="min-w-0">
          <p className="text-[10px] font-semibold sm:text-[11px]">
            9 subscriptions costing{" "}
            <span className="tnum text-[var(--accent-ink)]">$2,327</span> a year
          </p>
          <p className="truncate text-[8px] text-[var(--text-secondary)] sm:text-[9px]">
            Bills are listed separately — those aren&apos;t optional.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <Tile label="Subscriptions" value="$194/mo" sub="9 active" />
        <Tile label="Bills" value="$2,255/mo" sub="5 active" />
        <Tile label="Total recurring" value="$2,449/mo" sub="14 active" />
      </div>

      <div className="min-h-0 flex-1 overflow-hidden rounded-lg border bg-[var(--surface-1)]">
        <div className="flex h-full flex-col justify-around divide-y">
          {SUBS.map((s) => (
            <div key={s.m} className="flex items-center gap-2 px-3 py-2">
              <Avatar initials={s.i} color={s.c} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[9px] font-medium sm:text-[10px]">{s.m}</p>
                <p className="truncate text-[8px] text-[var(--text-muted)]">
                  {s.freq} · {s.next}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className="tnum text-[9px] font-medium sm:text-[10px]">{s.amt}</p>
                <p className="tnum text-[8px] text-[var(--text-muted)]">{s.yr}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </Frame>
  );
}

// ----------------------------------------------------------------- upcoming --

const UPCOMING = [
  { d: "Aug 1", m: "Northwind Rent", amt: "−$1,800", kind: "Bill", c: "var(--series-1)", i: "NR" },
  { d: "Aug 6", m: "Adobe Creative Cloud", amt: "−$59.99", kind: "Subscription", c: "var(--series-5)", i: "AC" },
  { d: "Aug 9", m: "Northwind Systems", amt: "+$2,494", kind: "Payday", c: "var(--series-1)", i: "NS", income: true },
  { d: "Aug 12", m: "Con Edison", amt: "−$142.18", kind: "Bill", c: "var(--series-6)", i: "CE" },
  { d: "Aug 15", m: "Netflix", amt: "−$22.99", kind: "Subscription", c: "var(--series-4)", i: "N" },
];

export function UpcomingScreen() {
  return (
    <Frame active="Upcoming">
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <Tile label="Going out" value="$2,431" sub="Next 30 days" tone="negative" />
        <Tile label="Coming in" value="$4,988" sub="2 paydays" tone="positive" />
        <Tile label="Cash after 30 days" value="$4,412" sub="From $1,855 today" />
      </div>

      <Panel title="Next 30 days" fill>
        <div className="flex flex-1 flex-col justify-around gap-1.5">
          {UPCOMING.map((u) => (
            <div key={u.d + u.m} className="flex items-center gap-2">
              <span className="w-10 shrink-0 text-[8px] text-[var(--text-muted)] sm:text-[9px]">
                {u.d}
              </span>
              <Avatar initials={u.i} color={u.c} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[9px] font-medium sm:text-[10px]">{u.m}</p>
                <p className="text-[8px] text-[var(--text-muted)]">{u.kind}</p>
              </div>
              <span
                className={`tnum shrink-0 text-[9px] font-medium sm:text-[10px] ${
                  u.income ? "text-[var(--positive)]" : ""
                }`}
              >
                {u.amt}
              </span>
            </div>
          ))}
        </div>
      </Panel>
    </Frame>
  );
}

// ----------------------------------------------------------------- accounts --

const ACCOUNTS = [
  { bank: "Chase", i: "C", c: "var(--series-3)", rows: [
    { n: "Everyday Checking", t: "checking ••8774", v: "$1,854.76" },
    { n: "Savings", t: "savings ••2201", v: "$16,748.82" },
  ]},
  { bank: "American Express", i: "AX", c: "var(--series-8)", rows: [
    { n: "Blue Cash Everyday", t: "credit ••8200", v: "−$1,412.09" },
    { n: "Rewards Card", t: "credit ••6165", v: "−$1,562.06" },
  ]},
];

export function AccountsScreen() {
  return (
    <Frame active="Accounts">
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <Tile label="Cash" value="$18,603" sub="2 accounts" />
        <Tile label="Owed" value="$2,974" sub="2 cards" tone="negative" />
        <Tile label="Net worth" value="$15,629" sub="Across 4 accounts" />
      </div>

      {ACCOUNTS.map((a) => (
        <div
          key={a.bank}
          className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border bg-[var(--surface-1)]"
        >
          <div className="flex items-center gap-2 border-b bg-[var(--surface-2)]/50 px-3 py-2">
            <Avatar initials={a.i} color={a.c} />
            <span className="text-[9px] font-semibold sm:text-[10px]">{a.bank}</span>
          </div>
          <div className="flex flex-1 flex-col justify-around divide-y">
            {a.rows.map((r) => (
              <div key={r.n} className="flex items-center justify-between px-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-[9px] font-medium sm:text-[10px]">{r.n}</p>
                  <p className="text-[8px] text-[var(--text-muted)]">{r.t}</p>
                </div>
                <span className="tnum shrink-0 text-[9px] font-medium sm:text-[10px]">{r.v}</span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </Frame>
  );
}

// ------------------------------------------------------------------ helpers --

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

export const SCREENS = [
  {
    id: "dashboard",
    name: "Dashboard",
    caption: "Balances, spending against last month, and where the money actually went.",
    Screen: DashboardScreen,
  },
  {
    id: "transactions",
    name: "Transactions",
    caption: "Every charge grouped by day with a running daily total, searchable and filterable.",
    Screen: TransactionsScreen,
  },
  {
    id: "subscriptions",
    name: "Subscriptions",
    caption: "Recurring charges found by their rhythm, with subscriptions split from bills.",
    Screen: SubscriptionsScreen,
  },
  {
    id: "upcoming",
    name: "Upcoming",
    caption: "A 30-day forward calendar of what leaves, what arrives, and what's left after.",
    Screen: UpcomingScreen,
  },
  {
    id: "accounts",
    name: "Accounts",
    caption: "Linked banks and cards, grouped by institution with balances and masks.",
    Screen: AccountsScreen,
  },
];

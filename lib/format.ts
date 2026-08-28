export function money(n: number, opts: { cents?: boolean; sign?: boolean } = {}) {
  const { cents = true, sign = false } = opts;
  const s = Math.abs(n).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: cents ? 2 : 0,
  });
  if (!sign) return n < 0 ? `-${s}` : s;
  return n < 0 ? `-${s}` : `+${s}`;
}

/**
 * Compact form for axis ticks: $1.2k, $18k.
 *
 * The tier is chosen from the *rounded* value, not the raw one. Testing `abs`
 * directly let 999.5 fall through to the sub-1k branch and render as "$1000" —
 * a tick wider than every other tick, and inconsistent with moneyShort(1000).
 */
export function moneyShort(n: number) {
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (Math.round(abs) >= 1000) {
    return `${sign}$${(abs / 1000).toFixed(abs >= 10_000 ? 0 : 1)}k`;
  }
  return `${sign}$${Math.round(abs)}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * Today as YYYY-MM-DD in UTC.
 *
 * The single definition of "today" for everything that compares against stored
 * DATE columns — detection, the forward calendar, manually added subscriptions.
 * It was written out longhand in four places; sharing it keeps a server render
 * and the client that hydrates it from disagreeing about which day it is, which
 * is how the 30-day calendar ended up a day out of step with its own bars.
 */
export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Parses YYYY-MM-DD as a local calendar date — `new Date(str)` treats it as UTC
 *  and can shift the day backwards west of Greenwich. */
export function parseDay(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

/** Whole days from `fromIso` to `toIso`, both YYYY-MM-DD. Negative in the past. */
export function daysUntil(toIso: string, fromIso: string): number {
  return Math.round((parseDay(toIso).getTime() - parseDay(fromIso).getTime()) / 86_400_000);
}

export function formatDay(iso: string) {
  const d = parseDay(iso);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

export function formatDayFull(iso: string) {
  const d = parseDay(iso);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

export function formatMonth(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  return `${MONTHS[m - 1]} ${String(y).slice(2)}`;
}

export function formatMonthLong(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  return `${["January","February","March","April","May","June","July","August","September","October","November","December"][m - 1]} ${y}`;
}

/** "in 3 days" / "today" / "5 days ago" */
export function relativeDay(iso: string, today = new Date()) {
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const days = Math.round((parseDay(iso).getTime() - t.getTime()) / 86_400_000);
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days === -1) return "yesterday";
  if (days > 0) return `in ${days} days`;
  return `${-days} days ago`;
}

export const FREQ_LABEL: Record<string, string> = {
  weekly: "Weekly",
  biweekly: "Every 2 weeks",
  monthly: "Monthly",
  quarterly: "Quarterly",
  yearly: "Yearly",
};

/** Stable category -> series-slot mapping, so a category keeps its color as
 *  filters change the set on screen. */
const CATEGORY_ORDER = [
  "Rent", "Groceries", "Dining", "Shopping", "Transportation", "Utilities",
  "Subscriptions", "Entertainment", "Health & Fitness", "Software", "Phone",
  "Insurance", "Travel", "Education", "Personal Care", "Other",
];

export function categoryColor(category: string) {
  const i = CATEGORY_ORDER.indexOf(category);
  const slot = (i >= 0 ? i : hashString(category)) % 8;
  return `var(--series-${slot + 1})`;
}

function hashString(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

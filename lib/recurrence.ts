/**
 * Recurrence detection: finds repeating charges (subscriptions) and repeating
 * deposits (paydays) in a raw transaction stream.
 *
 * The approach is deliberately statistical rather than merchant-list based, so
 * it catches a local gym or a landlord as readily as Netflix: group by
 * normalized merchant, look at the gaps between consecutive charges, and accept
 * a group when both the gaps and the amounts are consistent enough.
 */

import { todayIso } from "./format";

export type Freq = "weekly" | "biweekly" | "monthly" | "quarterly" | "yearly";

export type TxLike = {
  id: number;
  account_id: number;
  date: string; // YYYY-MM-DD
  name: string;
  merchant_name: string | null;
  amount: number;
  category: string;
};

export type Recurrence = {
  key: string;
  merchant_name: string;
  account_id: number;
  amount: number;
  frequency: Freq;
  category: string;
  last_date: string;
  next_date: string;
  occurrences: number;
  confidence: number;
};

const FREQ_DAYS: Record<Freq, number> = {
  weekly: 7,
  biweekly: 14,
  monthly: 30.44,
  quarterly: 91.3,
  yearly: 365.25,
};

// Tolerance is proportional to the period: a monthly charge can legitimately
// drift by a few days (weekends, month lengths), a yearly one by more.
const FREQ_WINDOW: Record<Freq, [number, number]> = {
  weekly: [6, 8],
  biweekly: [12, 16],
  monthly: [26, 35],
  quarterly: [83, 100],
  yearly: [330, 400],
};

/** Collapses the noise payment processors add so the same merchant groups together. */
export function normalizeMerchant(name: string): string {
  return name
    .toUpperCase()
    .replace(/^(SQ|TST|PY|PAYPAL|SP|IC)\s*\*+\s*/, "") // processor prefixes
    .replace(/\b(RECURRING|AUTOPAY|AUTO PAY|PAYMENT|PMT|DEBIT|ACH|POS|PURCHASE)\b/g, "")
    .replace(/#?\d{3,}/g, "") // store / reference numbers
    .replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, "") // embedded dates
    .replace(/[^A-Z0-9&' ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Picks the label to show for a group. The raw merchant strings are the best
 * source — re-casing the normalized key turns "ChatGPT Plus" into "Chatgpt
 * Plus" — so take the most frequent original spelling and only fall back to
 * title-casing the key when every row was an all-caps statement descriptor.
 */
export function displayName(key: string, originals: string[]): string {
  const counts = new Map<string, number>();
  for (const o of originals) {
    const trimmed = o.trim();
    if (trimmed) counts.set(trimmed, (counts.get(trimmed) ?? 0) + 1);
  }

  // Real casing wins outright, however rare. Blending casing into one score let
  // two "CHATGPT PLUS" rows outvote a single "ChatGPT Plus", and the fallback
  // then produced "Chatgpt Plus" — the exact mangling this function exists to
  // avoid. Frequency only breaks ties *within* the cased tier.
  let best: string | null = null;
  let bestCount = -1;
  for (const [name, n] of counts) {
    if (name === name.toUpperCase()) continue;
    if (n > bestCount) {
      bestCount = n;
      best = name;
    }
  }

  if (best) return best;

  return key
    .toLowerCase()
    .split(" ")
    .map((w) => (w.length <= 2 && w !== "at" ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
}

function classify(gapDays: number): Freq | null {
  for (const f of Object.keys(FREQ_WINDOW) as Freq[]) {
    const [lo, hi] = FREQ_WINDOW[f];
    if (gapDays >= lo && gapDays <= hi) return f;
  }
  return null;
}

/**
 * Advances a date by one period. Monthly and longer steps are calendar-aware —
 * a charge on the 31st lands on the last day of a short month, not in the next
 * one, which is what the bank actually does.
 */
export function advance(dateStr: string, freq: Freq): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  if (freq === "weekly" || freq === "biweekly") {
    const t = new Date(Date.UTC(y, m - 1, d + (freq === "weekly" ? 7 : 14)));
    return t.toISOString().slice(0, 10);
  }
  const addMonths = freq === "monthly" ? 1 : freq === "quarterly" ? 3 : 12;
  const targetMonth = m - 1 + addMonths;
  const lastDayOfTarget = new Date(Date.UTC(y, targetMonth + 1, 0)).getUTCDate();
  const t = new Date(Date.UTC(y, targetMonth, Math.min(d, lastDayOfTarget)));
  return t.toISOString().slice(0, 10);
}

/** Rolls `next` forward until it is on or after `today` — a charge that already
 *  landed shouldn't keep showing up as upcoming. */
function nextFuture(last: string, freq: Freq, today: string): string {
  let next = advance(last, freq);
  let guard = 0;
  while (next < today && guard++ < 60) next = advance(next, freq);
  return next;
}

type DetectOpts = {
  /** Sign of transactions to consider: "debit" = spending, "credit" = income. */
  direction: "debit" | "credit";
  minOccurrences?: number;
  today?: string;
};

export function detectRecurring(txs: TxLike[], opts: DetectOpts): Recurrence[] {
  const today = opts.today ?? todayIso();
  const minOcc = opts.minOccurrences ?? 3;

  const relevant = txs.filter((t) =>
    opts.direction === "debit" ? t.amount > 0 : t.amount < 0,
  );

  const groups = new Map<string, TxLike[]>();
  for (const t of relevant) {
    const key = normalizeMerchant(t.merchant_name ?? t.name);
    if (key.length < 3) continue;
    const g = groups.get(key);
    if (g) g.push(t);
    else groups.set(key, [t]);
  }

  const out: Recurrence[] = [];

  for (const [key, rawGroup] of groups) {
    if (rawGroup.length < minOcc) continue;

    // One charge per day per merchant — a double-swipe at the same coffee shop
    // shouldn't read as two periods.
    const byDate = new Map<string, TxLike>();
    for (const t of [...rawGroup].sort((a, b) => a.date.localeCompare(b.date))) {
      if (!byDate.has(t.date)) byDate.set(t.date, t);
    }
    const group = [...byDate.values()];
    if (group.length < minOcc) continue;

    const gaps: number[] = [];
    for (let i = 1; i < group.length; i++) gaps.push(daysBetween(group[i - 1].date, group[i].date));

    const medGap = median(gaps);
    const freq = classify(medGap);
    if (!freq) continue;

    // Gap regularity: how far the typical gap strays from the median, relative
    // to the period. A monthly bill drifting 2 days is fine; 12 days is not.
    const gapDev = median(gaps.map((g) => Math.abs(g - medGap)));
    const gapScore = Math.max(0, 1 - gapDev / (FREQ_DAYS[freq] * 0.25));
    if (gapScore <= 0) continue;

    const amounts = group.map((t) => Math.abs(t.amount));
    const medAmt = median(amounts);
    if (medAmt <= 0) continue;
    const amtDev = median(amounts.map((a) => Math.abs(a - medAmt))) / medAmt;
    // Utilities and paychecks vary; a 30% typical swing is still recurring.
    const amtScore = Math.max(0, 1 - amtDev / 0.3);
    if (amtScore <= 0) continue;

    const occScore = Math.min(1, group.length / 6);
    const confidence = Math.round((0.45 * gapScore + 0.35 * amtScore + 0.2 * occScore) * 1000) / 1000;
    if (confidence < 0.5) continue;

    // A "monthly" charge last seen 8 months ago is a dead subscription, not an
    // upcoming one. Require the streak to still be live.
    const last = group[group.length - 1];
    if (daysBetween(last.date, today) > FREQ_DAYS[freq] * 2.5) continue;

    out.push({
      key,
      merchant_name: displayName(key, group.map((t) => t.merchant_name ?? t.name)),
      account_id: last.account_id,
      amount: Math.round(medAmt * 100) / 100,
      frequency: freq,
      category: last.category,
      last_date: last.date,
      next_date: nextFuture(last.date, freq, today),
      occurrences: group.length,
      confidence,
    });
  }

  return out.sort((a, b) => b.confidence - a.confidence || b.amount - a.amount);
}

/**
 * Splits recurring charges into the two things users treat differently: bills
 * they have to pay, and subscriptions they could cancel. Rocket Money-style
 * "you could save $X" only makes sense for the latter.
 */
const BILL_CATEGORIES = new Set([
  "Rent", "Mortgage", "Utilities", "Phone", "Insurance", "Loan",
  "Student Loan", "Childcare", "Taxes", "Medical",
]);

export function classifyKind(category: string): "bill" | "subscription" {
  return BILL_CATEGORIES.has(category) ? "bill" : "subscription";
}

export function annualCost(amount: number, freq: Freq): number {
  const perYear = { weekly: 52, biweekly: 26, monthly: 12, quarterly: 4, yearly: 1 }[freq];
  return Math.round(amount * perYear * 100) / 100;
}

export function monthlyCost(amount: number, freq: Freq): number {
  return Math.round((annualCost(amount, freq) / 12) * 100) / 100;
}

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { advance, annualCost, monthlyCost, type Freq } from "@/lib/recurrence";

/**
 * lib/insights.ts is SQL-heavy and needs a live Postgres, so this file tests the
 * arithmetic underneath it rather than the queries themselves:
 *
 *  1. the monthly-equivalent conversion, which exists twice — once as the SQL
 *     `MONTHLY_FACTOR` CASE in lib/insights.ts and once as monthlyCost/annualCost
 *     in lib/recurrence.ts. The dashboard tile reads "$X/mo · $Y a year" off the
 *     SQL side and the detail views off the TS side; if they drift the same
 *     subscription reports two different prices.
 *  2. the 30-day forward expansion in upcoming(), replicated here on top of the
 *     real advance().
 *  3. float-to-cents summing, which is what the pg NUMERIC parser
 *     (`types.setTypeParser(NUMERIC, parseFloat)` in lib/db.ts) hands us.
 */

const FREQS: Freq[] = ["weekly", "biweekly", "monthly", "quarterly", "yearly"];

/** Mirror of the SQL `MONTHLY_FACTOR` CASE in lib/insights.ts. */
const SQL_MONTHLY_FACTOR: Record<Freq, number> = {
  weekly: 52 / 12,
  biweekly: 26 / 12,
  monthly: 1,
  quarterly: 1 / 3,
  yearly: 1 / 12,
};

/** Documented periods-per-year, matching annualCost() in lib/recurrence.ts. */
const PER_YEAR: Record<Freq, number> = {
  weekly: 52,
  biweekly: 26,
  monthly: 12,
  quarterly: 4,
  yearly: 1,
};

/** Realistic 2-decimal subscription/bill amounts, plus the awkward small ones. */
const AMOUNTS = [
  0.01, 0.99, 1.0, 4.99, 5.55, 7.25, 9.99, 12.99, 15.49, 19.99, 42.37, 63.44,
  89.99, 109.95, 235.1, 318.72, 1200.0, 1891.83, 9999.99,
];

const CENT = 0.01;

// ---------------------------------------------------------------------------
// 1. monthly-equivalent conversion
// ---------------------------------------------------------------------------

describe("monthly-equivalent conversion", () => {
  it("converts a $120 charge at each cadence to the right monthly figure", () => {
    // Worked by hand so a silently-edited factor cannot make this test agree
    // with itself.
    expect(120 * SQL_MONTHLY_FACTOR.weekly).toBeCloseTo(520, 10); // 120 * 52 / 12
    expect(120 * SQL_MONTHLY_FACTOR.biweekly).toBeCloseTo(260, 10); // 120 * 26 / 12
    expect(120 * SQL_MONTHLY_FACTOR.monthly).toBeCloseTo(120, 10);
    expect(120 * SQL_MONTHLY_FACTOR.quarterly).toBeCloseTo(40, 10);
    expect(120 * SQL_MONTHLY_FACTOR.yearly).toBeCloseTo(10, 10);
  });

  it("annualCost() charges the documented number of periods per year", () => {
    for (const freq of FREQS) {
      expect(annualCost(100, freq)).toBe(100 * PER_YEAR[freq]);
    }
    // Spot values a reader can check unaided.
    expect(annualCost(9.99, "monthly")).toBe(119.88);
    expect(annualCost(119.88, "yearly")).toBe(119.88);
    expect(annualCost(4.99, "weekly")).toBe(259.48);
    expect(annualCost(25, "quarterly")).toBe(100);
  });

  it("monthlyCost() equals annualCost()/12 to within a cent for every frequency and amount", () => {
    for (const freq of FREQS) {
      for (const amount of AMOUNTS) {
        const drift = Math.abs(annualCost(amount, freq) / 12 - monthlyCost(amount, freq));
        expect(
          drift,
          `annualCost/12 vs monthlyCost drifted for ${amount} ${freq}`,
        ).toBeLessThan(CENT);
      }
    }
  });

  it("the SQL factor and monthlyCost() agree to within a cent for every frequency and amount", () => {
    for (const freq of FREQS) {
      for (const amount of AMOUNTS) {
        const sql = amount * SQL_MONTHLY_FACTOR[freq];
        const ts = monthlyCost(amount, freq);
        expect(
          Math.abs(sql - ts),
          `SQL MONTHLY_FACTOR vs monthlyCost drifted for ${amount} ${freq}: ${sql} vs ${ts}`,
        ).toBeLessThan(CENT);
      }
    }
  });

  it("the SQL factor and monthlyCost() agree across a dense sweep of cent-valued amounts", () => {
    // Half a cent is the most rounding to cents can ever cost; anything larger
    // means the two definitions genuinely disagree rather than merely rounding.
    const HALF_CENT = 0.005 + 1e-9;
    for (const freq of FREQS) {
      for (let cents = 1; cents <= 500_000; cents += 137) {
        const amount = cents / 100;
        const drift = Math.abs(amount * SQL_MONTHLY_FACTOR[freq] - monthlyCost(amount, freq));
        expect(drift, `drift ${drift} at ${amount} ${freq}`).toBeLessThanOrEqual(HALF_CENT);
      }
    }
  });

  it("keeps the SQL MONTHLY_FACTOR source in step with the TS helpers", () => {
    // Reads the real CASE expression out of lib/insights.ts. If someone edits
    // the SQL (or adds a cadence) without touching monthlyCost(), this fails.
    const src = readFileSync(new URL("../lib/insights.ts", import.meta.url), "utf8");
    const block = /const MONTHLY_FACTOR = `([\s\S]*?)`;/.exec(src);
    expect(block, "MONTHLY_FACTOR literal not found in lib/insights.ts").not.toBeNull();
    const sql = block![1];

    const parseNumber = (expr: string): number => {
      const m = /^\s*([\d.]+)\s*(?:\/\s*([\d.]+)\s*)?$/.exec(expr);
      if (!m) throw new Error(`unparseable SQL factor: ${expr}`);
      return m[2] ? Number(m[1]) / Number(m[2]) : Number(m[1]);
    };

    for (const freq of FREQS) {
      const branch = new RegExp(`WHEN\\s+'${freq}'\\s+THEN\\s+([^W]+?)\\s*(?=WHEN|ELSE|$)`).exec(sql);
      expect(branch, `${freq} has no explicit branch in MONTHLY_FACTOR`).not.toBeNull();
      const factor = parseNumber(branch![1]);
      expect(factor, `${freq} factor`).toBeCloseTo(SQL_MONTHLY_FACTOR[freq], 12);
      // and the factor really does reproduce the TS monthly figure
      expect(Math.abs(100 * factor - monthlyCost(100, freq))).toBeLessThan(CENT);
    }

    // An unrecognised cadence falls back to "treat it as monthly".
    const fallback = /ELSE\s+([\d./]+)\s+END/.exec(sql);
    expect(fallback).not.toBeNull();
    expect(parseNumber(fallback![1])).toBe(1);
  });

  it("keeps the dashboard's monthly tile and its 'a year' hint within a few cents", () => {
    // app/(app)/dashboard/page.tsx renders `subscriptionMonthly * 12` as the
    // annual figure, where subscriptionMonthly is already rounded to cents.
    // That amplifies the rounding by 12x, so pin the bound.
    for (const freq of FREQS) {
      for (const amount of AMOUNTS) {
        const tileMonthly = Math.round(amount * SQL_MONTHLY_FACTOR[freq] * 100) / 100;
        const drift = Math.abs(tileMonthly * 12 - annualCost(amount, freq));
        expect(drift, `${amount} ${freq}: ${tileMonthly * 12} vs ${annualCost(amount, freq)}`)
          .toBeLessThanOrEqual(0.06 + 1e-9);
      }
    }
  });

  it("is monotonic and zero-safe", () => {
    for (const freq of FREQS) {
      expect(monthlyCost(0, freq)).toBe(0);
      expect(annualCost(0, freq)).toBe(0);
      expect(monthlyCost(20, freq)).toBeGreaterThan(monthlyCost(10, freq));
    }
    // A weekly charge costs more per month than the same amount charged yearly.
    expect(monthlyCost(10, "weekly")).toBeGreaterThan(monthlyCost(10, "biweekly"));
    expect(monthlyCost(10, "biweekly")).toBeGreaterThan(monthlyCost(10, "monthly"));
    expect(monthlyCost(10, "monthly")).toBeGreaterThan(monthlyCost(10, "quarterly"));
    expect(monthlyCost(10, "quarterly")).toBeGreaterThan(monthlyCost(10, "yearly"));
  });
});

// ---------------------------------------------------------------------------
// 2. forward projection (the 30-day expansion inside upcoming())
// ---------------------------------------------------------------------------

const DAY_MS = 86_400_000;

function iso(t: number): string {
  return new Date(t).toISOString().slice(0, 10);
}

function toMs(isoDate: string): number {
  return Date.parse(`${isoDate}T00:00:00Z`);
}

function shift(isoDate: string, days: number): string {
  return iso(toMs(isoDate) + days * DAY_MS);
}

/**
 * Replicates the expansion loop in insights.upcoming() exactly, including its
 * inclusive end boundary and its 60-iteration runaway guard.
 */
function project(nextDate: string, freq: Freq, todayIso: string, days = 30): string[] {
  const end = shift(todayIso, days);
  const out: string[] = [];
  let date = nextDate;
  for (let i = 0; i < 60 && date <= end; i++) {
    if (date >= todayIso) out.push(date);
    date = advance(date, freq);
  }
  return out;
}

/** Every start-of-window date across a leap year and the year after it. */
const TODAYS: string[] = Array.from({ length: 730 }, (_, i) => shift("2024-01-01", i));

describe("30-day forward projection", () => {
  it("a biweekly item lands 2-3 times", () => {
    for (const today of TODAYS) {
      // next_date is always inside the current period, i.e. today .. today+13.
      for (let offset = 0; offset < 14; offset++) {
        const n = project(shift(today, offset), "biweekly", today).length;
        expect(n, `biweekly from ${today}+${offset}`).toBeGreaterThanOrEqual(2);
        expect(n, `biweekly from ${today}+${offset}`).toBeLessThanOrEqual(3);
      }
    }
  });

  it("a weekly item lands 4-5 times", () => {
    for (const today of TODAYS) {
      for (let offset = 0; offset < 7; offset++) {
        const n = project(shift(today, offset), "weekly", today).length;
        expect(n, `weekly from ${today}+${offset}`).toBeGreaterThanOrEqual(4);
        expect(n, `weekly from ${today}+${offset}`).toBeLessThanOrEqual(5);
      }
    }
  });

  it("a monthly item lands once when the next charge is more than 30 days out", () => {
    for (const today of ["2024-01-05", "2024-03-10", "2025-07-01", "2025-08-14", "2025-12-25"]) {
      expect(project(today, "monthly", today), `monthly from ${today}`).toEqual([today]);
    }
  });

  it("a monthly item never lands more than twice, and only twice when the next charge is genuinely inside the window", () => {
    // The window runs today .. today+30 inclusive (31 calendar days), so a
    // monthly charge anchored in a 28/29/30-day month really does fall twice —
    // e.g. Jun 15 and Jul 15 are 30 days apart. See the note in the summary.
    for (const today of TODAYS) {
      const dates = project(today, "monthly", today);
      expect(dates.length, `monthly from ${today}`).toBeGreaterThanOrEqual(1);
      expect(dates.length, `monthly from ${today}`).toBeLessThanOrEqual(2);
      expect(dates[0]).toBe(today);
      if (dates.length === 2) {
        const gap = (toMs(dates[1]) - toMs(dates[0])) / DAY_MS;
        expect(gap, `${today} -> ${dates[1]}`).toBeLessThanOrEqual(30);
        expect(advance(today, "monthly")).toBe(dates[1]);
      }
    }
  });

  it("a February-anchored monthly bill falls twice in the window", () => {
    expect(project("2024-02-10", "monthly", "2024-02-10")).toEqual(["2024-02-10", "2024-03-10"]);
    expect(project("2025-02-01", "monthly", "2025-02-01")).toEqual(["2025-02-01", "2025-03-01"]);
    // End-of-month clamping is the bank's behaviour, not a skipped month. It
    // also pulls the second charge inside the window from a 31-day month.
    expect(project("2024-01-31", "monthly", "2024-01-31")).toEqual(["2024-01-31", "2024-02-29"]);
    expect(project("2025-05-31", "monthly", "2025-05-31")).toEqual(["2025-05-31", "2025-06-30"]);
  });

  it("a yearly item lands 0 or 1 times, and exactly once iff its next date is inside the window", () => {
    for (const today of TODAYS) {
      for (const offset of [0, 1, 15, 29, 30, 31, 45, 200, 364]) {
        const next = shift(today, offset);
        const dates = project(next, "yearly", today);
        expect(dates.length, `yearly from ${today}+${offset}`).toBeLessThanOrEqual(1);
        expect(dates.length).toBe(offset <= 30 ? 1 : 0);
        if (dates.length) expect(dates[0]).toBe(next);
      }
    }
  });

  it("a quarterly item lands 0 or 1 times", () => {
    for (const today of TODAYS) {
      for (const offset of [0, 7, 30, 31, 60, 89]) {
        const n = project(shift(today, offset), "quarterly", today).length;
        expect(n, `quarterly from ${today}+${offset}`).toBe(offset <= 30 ? 1 : 0);
      }
    }
  });

  it("never projects a date before the start of the window, however stale next_date is", () => {
    for (const today of TODAYS.filter((_, i) => i % 7 === 0)) {
      for (const freq of FREQS) {
        for (const offset of [-90, -45, -31, -30, -14, -7, -1, 0, 1, 30]) {
          for (const date of project(shift(today, offset), freq, today)) {
            expect(
              date >= today,
              `${freq} from ${today}${offset} projected ${date} before ${today}`,
            ).toBe(true);
          }
        }
      }
    }
  });

  it("never projects a date past the end of the window", () => {
    for (const today of TODAYS.filter((_, i) => i % 11 === 0)) {
      const end = shift(today, 30);
      for (const freq of FREQS) {
        for (let offset = -30; offset <= 30; offset += 3) {
          for (const date of project(shift(today, offset), freq, today)) {
            expect(date <= end, `${freq} projected ${date} past ${end}`).toBe(true);
          }
        }
      }
    }
  });

  it("catches a stale next_date up into the window rather than dropping it", () => {
    // A weekly charge whose stored next_date is three weeks old still shows the
    // same 4-5 occurrences as a fresh one.
    const dates = project("2025-05-25", "weekly", "2025-06-15");
    expect(dates).toEqual(["2025-06-15", "2025-06-22", "2025-06-29", "2025-07-06", "2025-07-13"]);
  });

  it("emits occurrences in ascending order with no duplicates", () => {
    for (const freq of FREQS) {
      const dates = project("2025-03-01", freq, "2025-03-01");
      expect([...dates].sort()).toEqual(dates);
      expect(new Set(dates).size).toBe(dates.length);
    }
  });

  it("the 60-iteration guard drops an item that is more than ~59 periods stale", () => {
    // Deliberate cliff in upcoming(): the loop gives up before walking a very
    // old weekly row all the way to today. 59 weekly steps ~= 413 days.
    expect(project("2024-01-05", "weekly", "2025-06-15")).toEqual([]);
    // Just inside the guard it still works.
    expect(project(shift("2025-06-15", -7 * 55), "weekly", "2025-06-15").length).toBeGreaterThan(0);
  });

  it("terminates even for a stale yearly row (the guard cannot spin)", () => {
    expect(project("1999-01-01", "yearly", "2025-06-15")).toEqual([]);
    expect(project("1999-01-01", "monthly", "2025-06-15")).toEqual([]);
  });

  it("respects a non-default window length", () => {
    expect(project("2025-06-15", "weekly", "2025-06-15", 7)).toEqual(["2025-06-15", "2025-06-22"]);
    expect(project("2025-06-15", "weekly", "2025-06-15", 0)).toEqual(["2025-06-15"]);
    expect(project("2025-06-16", "weekly", "2025-06-15", 0)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 3. floating-point money (guards the parseFloat NUMERIC parser in lib/db.ts)
// ---------------------------------------------------------------------------

/** What pg hands back for a NUMERIC(14,2) column after the custom type parser. */
const parseNumeric = (v: string) => parseFloat(v);

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const roundCents = (n: number) => Math.round(n * 100) / 100;
/** Exact reference total, computed in integer cents. */
const exactTotal = (xs: number[]) => xs.reduce((a, b) => a + Math.round(b * 100), 0) / 100;

describe("floating-point money", () => {
  // A real statement slice whose naive float sum lands off the exact total.
  const statement = [9.99, 15.49, 4.99, 12.99, 7.25, 19.99, 3.33, 109.95];

  it("naive summation of 2-decimal amounts is not exact (so the rounding matters)", () => {
    expect(sum(statement)).not.toBe(183.98);
    expect(sum(statement)).toBeGreaterThan(183.98);
    expect(sum([0.1, 0.2, 0.3])).not.toBe(0.6);
  });

  it("rounding the sum to cents recovers the exact total", () => {
    expect(roundCents(sum(statement))).toBe(183.98);
    expect(roundCents(sum(statement))).toBe(exactTotal(statement));
    expect(roundCents(sum([0.1, 0.2, 0.3]))).toBe(0.6);
  });

  it("rounds a large realistic month of spending exactly", () => {
    const month = [
      1200.0, 89.99, 15.99, 42.37, 7.99, 1.99, 235.1, 63.44, 9.99, 5.55, 0.99, 318.72,
    ];
    expect(roundCents(sum(month))).toBe(1992.12);
    expect(roundCents(sum(month))).toBe(exactTotal(month));
  });

  it("agrees with integer-cent arithmetic over many random 2-decimal lists", () => {
    let seed = 20260728;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (let trial = 0; trial < 300; trial++) {
      const xs = Array.from({ length: 40 }, () => Math.round(rnd() * 500_00) / 100);
      expect(roundCents(sum(xs)), `trial ${trial}`).toBe(exactTotal(xs));
    }
  });

  it("survives mixed signs (Plaid: positive is money out, negative is money in)", () => {
    const mixed = [1234.56, -1234.56, 0.07, -0.07, 19.99, -0.01];
    expect(roundCents(sum(mixed))).toBe(19.98);
    const refund = [59.99, -59.99];
    expect(roundCents(sum(refund))).toBe(0);
    expect(Object.is(roundCents(sum(refund)), 0)).toBe(true);
  });

  it("parseFloat round-trips every NUMERIC(14,2) value we care about", () => {
    for (const s of ["0.00", "0.01", "9.99", "1234.56", "1891.83", "-42.37", "99999999999.99"]) {
      expect(parseNumeric(s).toFixed(2)).toBe(Number(s).toFixed(2));
      expect(roundCents(parseNumeric(s))).toBe(Number(s));
    }
  });

  it("stays exact at the top of the documented ~1e9 money range", () => {
    // lib/db.ts justifies parseFloat by claiming every amount is well inside
    // float64's exact-integer-cents range. 2^53 cents is ~9.007e13.
    const big = [999_999_999.99, 0.01, -0.01, 999_999_999.99];
    expect(roundCents(sum(big))).toBe(1_999_999_999.98);
    expect(Number.isSafeInteger(Math.round(999_999_999.99 * 100))).toBe(true);
  });
});

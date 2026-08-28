import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, test } from "vitest";
import {
  FREQ_LABEL,
  categoryColor,
  formatDay,
  formatDayFull,
  formatMonth,
  formatMonthLong,
  money,
  moneyShort,
  parseDay,
  relativeDay,
  daysUntil,
  todayIso,
} from "@/lib/format";

/** Runs `fn` with the process timezone temporarily switched. Node re-reads
 *  process.env.TZ for every new Date, so this really does move the clock. */
function withTZ(tz: string, fn: () => void) {
  const prev = process.env.TZ;
  process.env.TZ = tz;
  try {
    fn();
  } finally {
    if (prev === undefined) delete process.env.TZ;
    else process.env.TZ = prev;
  }
}

// Zones on both sides of Greenwich, plus two with DST, so date maths cannot
// pass by accident just because CI happens to run in UTC.
const ZONES = ["UTC", "America/Los_Angeles", "America/New_York", "Pacific/Kiritimati", "Asia/Tokyo"];

describe("money", () => {
  it("formats a positive amount with cents by default", () => {
    expect(money(12.5)).toBe("$12.50");
    expect(money(1)).toBe("$1.00");
  });

  it("groups thousands", () => {
    expect(money(1234.56)).toBe("$1,234.56");
    expect(money(1234567.891)).toBe("$1,234,567.89");
    expect(money(1000)).toBe("$1,000.00");
    // Three digits must NOT get a separator.
    expect(money(999.99)).toBe("$999.99");
  });

  it("puts the minus outside the currency symbol", () => {
    expect(money(-1234.56)).toBe("-$1,234.56");
    expect(money(-42)).toBe("-$42.00");
    // Exactly one minus sign — the symbol is built from Math.abs(n).
    expect(money(-42).match(/-/g)).toHaveLength(1);
  });

  it("formats zero without a sign", () => {
    expect(money(0)).toBe("$0.00");
    expect(money(-0)).toBe("$0.00");
  });

  it("drops cents when cents:false, rounding to whole dollars", () => {
    expect(money(12.5, { cents: false })).toBe("$13");
    expect(money(12.4, { cents: false })).toBe("$12");
    expect(money(1234.56, { cents: false })).toBe("$1,235");
    expect(money(-1234.56, { cents: false })).toBe("-$1,235");
    expect(money(0, { cents: false })).toBe("$0");
  });

  it("adds an explicit + for non-negative amounts when sign:true", () => {
    expect(money(42, { sign: true })).toBe("+$42.00");
    expect(money(1234.56, { sign: true })).toBe("+$1,234.56");
    // Zero counts as non-negative, so it renders "+$0.00".
    expect(money(0, { sign: true })).toBe("+$0.00");
  });

  it("keeps the minus (never '+-') for negatives when sign:true", () => {
    expect(money(-42, { sign: true })).toBe("-$42.00");
    expect(money(-1234.56, { sign: true })).toBe("-$1,234.56");
    expect(money(-42, { sign: true })).not.toContain("+");
  });

  it("combines sign and cents:false", () => {
    expect(money(1234.56, { cents: false, sign: true })).toBe("+$1,235");
    expect(money(-1234.56, { cents: false, sign: true })).toBe("-$1,235");
  });

  it("keeps the sign of amounts that round away to zero", () => {
    // A rounding seam: the value is negative but displays as zero, so the
    // minus is all that distinguishes it. Locking it in either direction.
    expect(money(-0.001)).toBe("-$0.00");
    expect(money(-0.4, { cents: false })).toBe("-$0");
    expect(money(0.004)).toBe("$0.00");
  });

  it("is unaffected by the host timezone or locale-by-default", () => {
    for (const tz of ZONES) withTZ(tz, () => expect(money(1234.5)).toBe("$1,234.50"));
  });
});

describe("moneyShort", () => {
  it("renders sub-1000 amounts as whole dollars with no suffix", () => {
    expect(moneyShort(0)).toBe("$0");
    expect(moneyShort(42.4)).toBe("$42");
    expect(moneyShort(42.6)).toBe("$43");
    expect(moneyShort(999)).toBe("$999");
  });

  it("uses one decimal between 1,000 and 9,999", () => {
    expect(moneyShort(1000)).toBe("$1.0k");
    expect(moneyShort(1234)).toBe("$1.2k");
    expect(moneyShort(1250)).toBe("$1.3k");
    expect(moneyShort(9999)).toBe("$10.0k");
  });

  it("drops the decimal at 10,000 and above", () => {
    expect(moneyShort(10_000)).toBe("$10k");
    expect(moneyShort(18_000)).toBe("$18k"); // the documented example
    expect(moneyShort(10_499)).toBe("$10k");
    expect(moneyShort(10_500)).toBe("$11k");
  });

  it("switches from one decimal to none exactly at 10,000", () => {
    expect(moneyShort(9_999.4)).toBe("$10.0k");
    expect(moneyShort(10_000)).toBe("$10k");
  });

  it("mirrors the format for negatives", () => {
    expect(moneyShort(-42)).toBe("-$42");
    expect(moneyShort(-1500)).toBe("-$1.5k");
    expect(moneyShort(-25_000)).toBe("-$25k");
    // Rounds to zero but keeps the minus — same seam as money(-0.4, {cents:false}).
    expect(moneyShort(-0.2)).toBe("-$0");
    expect(moneyShort(-0)).toBe("$0"); // negative zero is not negative

  });

  it("has no millions tier — big values keep the k suffix", () => {
    expect(moneyShort(1_000_000)).toBe("$1000k");
    expect(moneyShort(-1_234_567)).toBe("-$1235k");
  });

  // Regression: the k-threshold used to be tested before rounding, so
  // 999.50–999.99 rendered as "$1000" — a tick wider than every other tick and
  // inconsistent with moneyShort(1000) === "$1.0k".
  it("compacts values that round up to 1,000", () => {
    expect(moneyShort(999.5)).toBe("$1.0k");
    expect(moneyShort(999.99)).toBe("$1.0k");
    expect(moneyShort(-999.5)).toBe("-$1.0k");
    // Just below the rounding boundary still uses the plain form.
    expect(moneyShort(999.4)).toBe("$999");
  });
});

describe("parseDay", () => {
  it("parses YYYY-MM-DD as a LOCAL calendar date, not UTC", () => {
    // The guard against `new Date('2026-03-01')`, which is UTC midnight and
    // therefore Feb 28 anywhere west of Greenwich.
    const d = parseDay("2026-03-01");
    expect(d.getDate()).toBe(1);
    expect(d.getMonth()).toBe(2);
    expect(d.getFullYear()).toBe(2026);
  });

  it("keeps the same calendar day in every timezone", () => {
    for (const tz of ZONES) {
      withTZ(tz, () => {
        const d = parseDay("2026-03-01");
        expect([d.getFullYear(), d.getMonth(), d.getDate()], `TZ=${tz}`).toEqual([2026, 2, 1]);
        // And it must genuinely differ from the naive UTC parse west of Greenwich.
        if (tz === "America/Los_Angeles") expect(new Date("2026-03-01").getDate()).toBe(28);
      });
    }
  });

  it("lands on local midnight", () => {
    const d = parseDay("2026-07-04");
    expect([d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds()]).toEqual([0, 0, 0, 0]);
  });

  it("handles the year boundary", () => {
    const jan1 = parseDay("2026-01-01");
    expect([jan1.getFullYear(), jan1.getMonth(), jan1.getDate()]).toEqual([2026, 0, 1]);
    const dec31 = parseDay("2025-12-31");
    expect([dec31.getFullYear(), dec31.getMonth(), dec31.getDate()]).toEqual([2025, 11, 31]);
  });

  it("handles a leap day", () => {
    const d = parseDay("2024-02-29");
    expect([d.getMonth(), d.getDate()]).toEqual([1, 29]);
  });

  it("defaults missing month/day components to the 1st of January", () => {
    const yearOnly = parseDay("2026");
    expect([yearOnly.getFullYear(), yearOnly.getMonth(), yearOnly.getDate()]).toEqual([2026, 0, 1]);
    const monthOnly = parseDay("2026-05");
    expect([monthOnly.getFullYear(), monthOnly.getMonth(), monthOnly.getDate()]).toEqual([2026, 4, 1]);
  });

  it("accepts zero-padded components", () => {
    const d = parseDay("2026-09-05");
    expect([d.getMonth(), d.getDate()]).toEqual([8, 5]);
  });
});

describe("formatDay", () => {
  it("formats as 'Mon D' with no zero padding", () => {
    expect(formatDay("2026-09-05")).toBe("Sep 5");
    expect(formatDay("2026-01-01")).toBe("Jan 1");
  });

  it("does not slip a day backwards on the 1st (UTC-shift guard)", () => {
    for (const tz of ZONES) {
      withTZ(tz, () => {
        expect(formatDay("2026-03-01"), `TZ=${tz}`).toBe("Mar 1");
        expect(formatDay("2026-01-01"), `TZ=${tz}`).toBe("Jan 1");
      });
    }
  });

  it("handles December and the end of the month", () => {
    expect(formatDay("2025-12-31")).toBe("Dec 31");
    expect(formatDay("2026-11-30")).toBe("Nov 30");
    expect(formatDay("2024-02-29")).toBe("Feb 29");
  });

  it("maps every month index to the right abbreviation", () => {
    const expected = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    expected.forEach((abbr, i) => {
      const iso = `2026-${String(i + 1).padStart(2, "0")}-15`;
      expect(formatDay(iso)).toBe(`${abbr} 15`);
    });
  });
});

describe("formatDayFull", () => {
  it("appends the four-digit year", () => {
    expect(formatDayFull("2026-03-01")).toBe("Mar 1, 2026");
    expect(formatDayFull("2025-12-31")).toBe("Dec 31, 2025");
  });

  it("reports the year of the given date, not of today", () => {
    expect(formatDayFull("2019-07-04")).toBe("Jul 4, 2019");
    expect(formatDayFull("2031-01-01")).toBe("Jan 1, 2031");
  });
});

describe("formatMonth", () => {
  it("renders 'Mon YY'", () => {
    expect(formatMonth("2026-01")).toBe("Jan 26");
    expect(formatMonth("2026-07")).toBe("Jul 26");
  });

  it("has no off-by-one at December", () => {
    expect(formatMonth("2025-12")).toBe("Dec 25");
    expect(formatMonth("2026-12")).toBe("Dec 26");
  });

  it("keeps a leading zero in the two-digit year", () => {
    expect(formatMonth("2007-03")).toBe("Mar 07");
  });

  it("ignores any trailing day component", () => {
    expect(formatMonth("2026-04-17")).toBe("Apr 26");
  });

  it("covers all twelve months", () => {
    const expected = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    expected.forEach((abbr, i) => {
      expect(formatMonth(`2026-${String(i + 1).padStart(2, "0")}`)).toBe(`${abbr} 26`);
    });
  });
});

describe("formatMonthLong", () => {
  it("spells the month out with a four-digit year", () => {
    expect(formatMonthLong("2026-03")).toBe("March 2026");
    expect(formatMonthLong("2026-01")).toBe("January 2026");
  });

  it("has no off-by-one at December or across the year boundary", () => {
    expect(formatMonthLong("2025-12")).toBe("December 2025");
    expect(formatMonthLong("2026-01")).toBe("January 2026");
  });

  it("covers all twelve months and agrees with formatMonth", () => {
    const long = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    long.forEach((name, i) => {
      const ym = `2026-${String(i + 1).padStart(2, "0")}`;
      expect(formatMonthLong(ym)).toBe(`${name} 2026`);
      // Short form must be a prefix of the long form, same month.
      expect(name.startsWith(formatMonth(ym).split(" ")[0])).toBe(true);
    });
  });
});

describe("relativeDay", () => {
  const today = new Date(2026, 6, 28); // Tue 28 Jul 2026, local midnight

  it("names the neighbouring days", () => {
    expect(relativeDay("2026-07-28", today)).toBe("today");
    expect(relativeDay("2026-07-29", today)).toBe("tomorrow");
    expect(relativeDay("2026-07-27", today)).toBe("yesterday");
  });

  it("counts forwards and backwards beyond one day", () => {
    expect(relativeDay("2026-07-30", today)).toBe("in 2 days");
    expect(relativeDay("2026-08-02", today)).toBe("in 5 days");
    expect(relativeDay("2026-07-26", today)).toBe("2 days ago");
    expect(relativeDay("2026-07-23", today)).toBe("5 days ago");
  });

  it("ignores the time of day on `today`", () => {
    const lateEvening = new Date(2026, 6, 28, 23, 59, 59, 999);
    expect(relativeDay("2026-07-28", lateEvening)).toBe("today");
    expect(relativeDay("2026-07-29", lateEvening)).toBe("tomorrow");
    const earlyMorning = new Date(2026, 6, 28, 0, 0, 1);
    expect(relativeDay("2026-07-27", earlyMorning)).toBe("yesterday");
  });

  it("crosses a month boundary", () => {
    expect(relativeDay("2026-03-01", new Date(2026, 1, 28))).toBe("tomorrow");
    expect(relativeDay("2026-02-28", new Date(2026, 2, 1))).toBe("yesterday");
    expect(relativeDay("2026-08-01", new Date(2026, 6, 28))).toBe("in 4 days");
    expect(relativeDay("2026-06-30", new Date(2026, 6, 3))).toBe("3 days ago");
  });

  it("crosses a leap day", () => {
    expect(relativeDay("2028-02-29", new Date(2028, 1, 28))).toBe("tomorrow");
    expect(relativeDay("2028-03-01", new Date(2028, 1, 28))).toBe("in 2 days");
  });

  it("crosses the year boundary", () => {
    expect(relativeDay("2027-01-01", new Date(2026, 11, 31))).toBe("tomorrow");
    expect(relativeDay("2026-12-31", new Date(2027, 0, 1))).toBe("yesterday");
    expect(relativeDay("2027-01-05", new Date(2026, 11, 31))).toBe("in 5 days");
    expect(relativeDay("2026-12-28", new Date(2027, 0, 2))).toBe("5 days ago");
  });

  it("is not thrown off by a DST transition", () => {
    for (const tz of ["America/Los_Angeles", "America/New_York", "UTC"]) {
      withTZ(tz, () => {
        // Spring forward (US: 8 Mar 2026) — the interval is 47 real hours.
        expect(relativeDay("2026-03-09", new Date(2026, 2, 7)), `TZ=${tz}`).toBe("in 2 days");
        // Fall back (US: 1 Nov 2026) — 49 real hours.
        expect(relativeDay("2026-11-02", new Date(2026, 9, 31)), `TZ=${tz}`).toBe("in 2 days");
        // A long span containing a transition must not drift by a whole day.
        expect(relativeDay("2026-07-01", new Date(2026, 0, 1)), `TZ=${tz}`).toBe("in 181 days");
      });
    }
  });

  it("defaults `today` to now", () => {
    const now = new Date();
    const iso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    expect(relativeDay(iso)).toBe("today");
  });
});

describe("FREQ_LABEL", () => {
  // Source of truth for the frequencies the app can persist and render.
  const FREQ_SOURCE = resolve(__dirname, "../lib/recurrence.ts");

  function declaredFrequencies(): string[] {
    const src = readFileSync(FREQ_SOURCE, "utf8");
    const line = src.match(/export type Freq\s*=\s*([^;]+);/);
    expect(line, "could not find the Freq union in lib/recurrence.ts").not.toBeNull();
    return [...line![1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  }

  it("has a label for every frequency in the Freq union", () => {
    const freqs = declaredFrequencies();
    expect(freqs.length).toBeGreaterThan(0);
    for (const f of freqs) {
      expect(FREQ_LABEL[f], `missing FREQ_LABEL entry for "${f}"`).toBeTruthy();
    }
  });

  it("has no labels for frequencies the app cannot produce", () => {
    expect(Object.keys(FREQ_LABEL).sort()).toEqual(declaredFrequencies().sort());
  });

  it("uses human wording rather than the raw key", () => {
    expect(FREQ_LABEL.weekly).toBe("Weekly");
    expect(FREQ_LABEL.biweekly).toBe("Every 2 weeks");
    expect(FREQ_LABEL.monthly).toBe("Monthly");
    expect(FREQ_LABEL.quarterly).toBe("Quarterly");
    expect(FREQ_LABEL.yearly).toBe("Yearly");
  });

  it("returns undefined for an unknown key so callers can fall back", () => {
    expect(FREQ_LABEL["daily"]).toBeUndefined();
    expect(FREQ_LABEL["Weekly"]).toBeUndefined(); // lookups are case-sensitive
  });
});

describe("categoryColor", () => {
  const KNOWN = [
    "Rent", "Groceries", "Dining", "Shopping", "Transportation", "Utilities",
    "Subscriptions", "Entertainment", "Health & Fitness", "Software", "Phone",
    "Insurance", "Travel", "Education", "Personal Care", "Other",
  ];

  it("maps known categories to their documented slots", () => {
    expect(categoryColor("Rent")).toBe("var(--series-1)");
    expect(categoryColor("Groceries")).toBe("var(--series-2)");
    expect(categoryColor("Dining")).toBe("var(--series-3)");
    expect(categoryColor("Entertainment")).toBe("var(--series-8)");
    expect(categoryColor("Other")).toBe("var(--series-8)");
  });

  it("always returns one of the eight defined series variables", () => {
    const inputs = [...KNOWN, "", "Crypto", "Pets", "unknown", "  ", "Ünïcödé ☕", "x".repeat(500), "0", "Other "];
    for (const c of inputs) {
      expect(categoryColor(c), `category=${JSON.stringify(c)}`).toMatch(/^var\(--series-[1-8]\)$/);
    }
  });

  it("gives the eight most common categories eight distinct colors", () => {
    const slots = KNOWN.slice(0, 8).map(categoryColor);
    expect(new Set(slots).size).toBe(8);
  });

  it("wraps around after eight known categories (only eight series colors exist)", () => {
    // Documented consequence of `% 8`: the 9th known category reuses slot 1.
    expect(categoryColor("Health & Fitness")).toBe(categoryColor("Rent"));
    expect(categoryColor("Software")).toBe(categoryColor("Groceries"));
  });

  it("is stable for the same category across calls", () => {
    for (const c of [...KNOWN, "Crypto", "Pets", ""]) {
      const first = categoryColor(c);
      for (let i = 0; i < 25; i++) expect(categoryColor(c)).toBe(first);
    }
  });

  it("is deterministic for unknown categories, not order- or set-dependent", () => {
    // Pinned so the hash cannot silently change and repaint every user's chart.
    expect(categoryColor("Crypto")).toBe("var(--series-2)");
    expect(categoryColor("Pets")).toBe("var(--series-5)");
    expect(categoryColor("")).toBe("var(--series-1)");
    // Interleaving other lookups must not disturb the result.
    const pets = categoryColor("Pets");
    categoryColor("Rent");
    categoryColor("Crypto");
    expect(categoryColor("Pets")).toBe(pets);
  });

  it("treats category names case- and whitespace-sensitively", () => {
    // "rent" is not in the ordered list, so it is hashed rather than slot 1.
    expect(categoryColor("rent")).not.toBe(categoryColor("Rent"));
    expect(categoryColor("Rent ")).not.toBe(categoryColor("Rent"));
  });
});

describe("todayIso", () => {
  it("is a YYYY-MM-DD string", () => {
    expect(todayIso()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("agrees with the UTC calendar date, whatever the process timezone", () => {
    // The point of the helper: a server in UTC and a browser west of it must
    // land on the same day, or a server-rendered calendar disagrees with the
    // client that hydrates it.
    for (const tz of ZONES) {
      withTZ(tz, () => {
        expect(todayIso()).toBe(new Date().toISOString().slice(0, 10));
      });
    }
  });
});

describe("daysUntil", () => {
  it("counts forwards, backwards, and the same day", () => {
    expect(daysUntil("2026-07-28", "2026-07-28")).toBe(0);
    expect(daysUntil("2026-07-29", "2026-07-28")).toBe(1);
    expect(daysUntil("2026-08-02", "2026-07-28")).toBe(5);
    expect(daysUntil("2026-07-27", "2026-07-28")).toBe(-1);
  });

  it("crosses months, years, and a leap day", () => {
    expect(daysUntil("2026-03-01", "2026-02-28")).toBe(1);
    expect(daysUntil("2027-01-01", "2026-12-31")).toBe(1);
    expect(daysUntil("2028-03-01", "2028-02-28")).toBe(2); // 29 Feb exists
    expect(daysUntil("2027-02-28", "2027-02-27")).toBe(1); // and in 2027 it does not
  });

  it("survives a DST transition in every zone", () => {
    // Spring forward makes one local day 23 hours long; without rounding, a
    // difference of 4.96 days would truncate to 4 and the "charges soon" badge
    // would flicker off a day early.
    for (const tz of ZONES) {
      withTZ(tz, () => {
        expect(daysUntil("2026-03-09", "2026-03-08")).toBe(1);
        expect(daysUntil("2026-11-02", "2026-11-01")).toBe(1);
        expect(daysUntil("2026-03-13", "2026-03-08")).toBe(5);
      });
    }
  });
});

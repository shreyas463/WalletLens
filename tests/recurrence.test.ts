import { describe, it, expect } from "vitest";
import {
  normalizeMerchant,
  displayName,
  advance,
  classifyKind,
  annualCost,
  monthlyCost,
  detectRecurring,
  type TxLike,
  type Freq,
  type Recurrence,
} from "@/lib/recurrence";

// ---------------------------------------------------------------------------
// fixtures
// ---------------------------------------------------------------------------

const TODAY = "2026-07-28";

let nextId = 1;

function tx(
  date: string,
  merchant: string,
  amount: number,
  over: Partial<TxLike> = {},
): TxLike {
  return {
    id: nextId++,
    account_id: 1,
    date,
    name: merchant,
    merchant_name: merchant,
    amount,
    category: "Entertainment",
    ...over,
  };
}

/** N transactions spaced by a fixed number of days. */
function everyNDays(
  start: string,
  stepDays: number,
  count: number,
  merchant: string,
  amount: number,
  over: Partial<TxLike> = {},
): TxLike[] {
  const out: TxLike[] = [];
  let cursor = Date.parse(start);
  for (let i = 0; i < count; i++) {
    out.push(tx(new Date(cursor).toISOString().slice(0, 10), merchant, amount, over));
    cursor += stepDays * 86_400_000;
  }
  return out;
}

/** N transactions one calendar period apart, using the module's own stepper. */
function everyPeriod(
  start: string,
  freq: Freq,
  count: number,
  merchant: string,
  amount: number,
  over: Partial<TxLike> = {},
): TxLike[] {
  const out: TxLike[] = [];
  let date = start;
  for (let i = 0; i < count; i++) {
    out.push(tx(date, merchant, amount, over));
    date = advance(date, freq);
  }
  return out;
}

function byKey(rs: Recurrence[], key: string): Recurrence | undefined {
  return rs.find((r) => r.key === key);
}

// ---------------------------------------------------------------------------
// normalizeMerchant
// ---------------------------------------------------------------------------

describe("normalizeMerchant", () => {
  it("strips payment-processor prefixes", () => {
    expect(normalizeMerchant("SQ *BLUE BOTTLE COFFEE")).toBe("BLUE BOTTLE COFFEE");
    expect(normalizeMerchant("TST* THE HALAL GUYS")).toBe("THE HALAL GUYS");
    expect(normalizeMerchant("PY *PLANET FITNESS")).toBe("PLANET FITNESS");
    expect(normalizeMerchant("SP * ALLBIRDS")).toBe("ALLBIRDS");
    expect(normalizeMerchant("IC* INSTACART")).toBe("INSTACART");
  });

  it("prefers the longest matching prefix so PAYPAL is not read as PY", () => {
    // "PY" is listed before "PAYPAL" in the alternation; if the regex did not
    // backtrack, "PAYPAL *SPOTIFY" would keep a stray "PAL *".
    expect(normalizeMerchant("PAYPAL *SPOTIFY")).toBe("SPOTIFY");
    expect(normalizeMerchant("PAYPAL*NYTIMES")).toBe("NYTIMES");
  });

  it("only strips a prefix at the start, and only when followed by an asterisk", () => {
    expect(normalizeMerchant("SQUARESPACE")).toBe("SQUARESPACE");
    // No asterisk => not a processor prefix, so the token survives.
    expect(normalizeMerchant("SQ COFFEE BAR")).toBe("SQ COFFEE BAR");
    // Mid-string processor noise is left alone.
    expect(normalizeMerchant("COFFEE SQ *BAR")).toBe("COFFEE SQ BAR");
  });

  it("drops store / reference numbers of three or more digits", () => {
    expect(normalizeMerchant("WALMART #1234")).toBe("WALMART");
    expect(normalizeMerchant("SAFEWAY 4471 SEATTLE")).toBe("SAFEWAY SEATTLE");
    expect(normalizeMerchant("SHELL OIL 57445123456")).toBe("SHELL OIL");
  });

  it("keeps short numbers, which are usually part of the brand", () => {
    expect(normalizeMerchant("STORE #12")).toBe("STORE 12");
    expect(normalizeMerchant("7 ELEVEN")).toBe("7 ELEVEN");
  });

  it("removes embedded dates in both 2- and 4-digit-year forms", () => {
    expect(normalizeMerchant("NETFLIX 01/15")).toBe("NETFLIX");
    expect(normalizeMerchant("ACME 12/25/24")).toBe("ACME");
    expect(normalizeMerchant("ACME 12/25/2024")).toBe("ACME");
    expect(normalizeMerchant("CITY UTILITIES 3/4")).toBe("CITY UTILITIES");
  });

  it("removes statement boilerplate words", () => {
    expect(normalizeMerchant("COMCAST RECURRING PAYMENT")).toBe("COMCAST");
    expect(normalizeMerchant("ACH DEBIT VERIZON WIRELESS")).toBe("VERIZON WIRELESS");
    expect(normalizeMerchant("POS PURCHASE TRADER JOE'S")).toBe("TRADER JOE'S");
    expect(normalizeMerchant("STATE FARM AUTOPAY")).toBe("STATE FARM");
  });

  it("does not eat boilerplate words that are only substrings", () => {
    expect(normalizeMerchant("POSTMATES")).toBe("POSTMATES");
    expect(normalizeMerchant("ACHILLES RUNNING CO")).toBe("ACHILLES RUNNING CO");
  });

  it("turns punctuation into separators but keeps & and apostrophes", () => {
    expect(normalizeMerchant("NETFLIX.COM")).toBe("NETFLIX COM");
    expect(normalizeMerchant("AT&T")).toBe("AT&T");
    expect(normalizeMerchant("TRADER JOE'S")).toBe("TRADER JOE'S");
    expect(normalizeMerchant("H-E-B")).toBe("H E B");
  });

  it("collapses whitespace and trims", () => {
    expect(normalizeMerchant("  netflix   \t com  ")).toBe("NETFLIX COM");
    expect(normalizeMerchant("SPOTIFY    USA")).toBe("SPOTIFY USA");
  });

  it("is idempotent", () => {
    for (const raw of ["SQ *BLUE BOTTLE #991", "PAYPAL *SPOTIFY 01/15", "  netflix.com  "]) {
      const once = normalizeMerchant(raw);
      expect(normalizeMerchant(once)).toBe(once);
    }
  });

  it("converges two spellings of the same merchant", () => {
    expect(normalizeMerchant("SQ *Blue Bottle Coffee #4471")).toBe(
      normalizeMerchant("blue bottle coffee"),
    );
    expect(normalizeMerchant("PAYPAL *SPOTIFY 07/01")).toBe(normalizeMerchant("Spotify"));
    expect(normalizeMerchant("NETFLIX.COM")).toBe(normalizeMerchant("Netflix .Com"));
  });

  it("can normalize down to an empty string for pure boilerplate", () => {
    expect(normalizeMerchant("ACH DEBIT 000123")).toBe("");
    expect(normalizeMerchant("")).toBe("");
  });
});

// ---------------------------------------------------------------------------
// displayName
// ---------------------------------------------------------------------------

describe("displayName", () => {
  it("keeps real casing rather than re-casing the normalized key", () => {
    expect(displayName("CHATGPT PLUS", ["ChatGPT Plus", "ChatGPT Plus", "ChatGPT Plus"])).toBe(
      "ChatGPT Plus",
    );
    expect(displayName("ICLOUD STORAGE", ["iCloud Storage", "iCloud Storage"])).toBe(
      "iCloud Storage",
    );
  });

  it("prefers the most frequent original spelling", () => {
    const originals = [
      "Blue Bottle Coffee",
      "Blue Bottle Coffee",
      "Blue Bottle Coffee",
      "Blue Bottle Coffee Co",
    ];
    expect(displayName("BLUE BOTTLE COFFEE", originals)).toBe("Blue Bottle Coffee");
  });

  it("breaks a frequency tie in favour of the spelling with real casing", () => {
    expect(displayName("SPOTIFY", ["SPOTIFY", "Spotify"])).toBe("Spotify");
  });

  // Regression: casing used to be folded into a single score, so two SHOUTED
  // rows outvoted one correctly-cased row and the fallback produced the exact
  // mangling the function exists to avoid.
  it("uses a real-cased original even when a SHOUTED spelling is more common", () => {
    expect(displayName("CHATGPT PLUS", ["CHATGPT PLUS", "CHATGPT PLUS", "ChatGPT Plus"])).toBe(
      "ChatGPT Plus",
    );
    expect(displayName("ICLOUD STORAGE", ["ICLOUD STORAGE", "iCloud Storage"])).toBe(
      "iCloud Storage",
    );
  });

  it("still prefers the most frequent spelling among the real-cased ones", () => {
    expect(
      displayName("BLUE BOTTLE", ["BLUE BOTTLE", "Blue Bottle Co", "Blue Bottle", "Blue Bottle"]),
    ).toBe("Blue Bottle");
  });

  it("title-cases the key when every original is ALL CAPS", () => {
    expect(displayName("BLUE BOTTLE COFFEE", ["BLUE BOTTLE COFFEE", "BLUE BOTTLE COFFEE"])).toBe(
      "Blue Bottle Coffee",
    );
    expect(displayName("NETFLIX", ["NETFLIX"])).toBe("Netflix");
  });

  it("uppercases short words when title-casing the key, except 'at'", () => {
    expect(displayName("IT SUPPORT CO", [])).toBe("IT Support CO");
    expect(displayName("DINNER AT JOES", [])).toBe("Dinner At Joes");
  });

  it("falls back to the key when there are no usable originals", () => {
    expect(displayName("PLANET FITNESS", [])).toBe("Planet Fitness");
    expect(displayName("PLANET FITNESS", ["   ", ""])).toBe("Planet Fitness");
  });

  it("trims whitespace off the chosen original", () => {
    expect(displayName("SPOTIFY", ["  Spotify  ", "  Spotify  "])).toBe("Spotify");
  });

  it("counts trimmed spellings as the same spelling", () => {
    // " Spotify " and "Spotify" are one spelling with count 3, so they beat the
    // two all-caps rows.
    expect(displayName("SPOTIFY", [" Spotify ", "Spotify", "Spotify", "SPOTIFY", "SPOTIFY"])).toBe(
      "Spotify",
    );
  });
});

// ---------------------------------------------------------------------------
// advance
// ---------------------------------------------------------------------------

describe("advance", () => {
  it("adds exactly 7 or 14 days", () => {
    expect(advance("2026-07-01", "weekly")).toBe("2026-07-08");
    expect(advance("2026-07-01", "biweekly")).toBe("2026-07-15");
  });

  it("carries day math across month and year boundaries", () => {
    expect(advance("2026-07-28", "weekly")).toBe("2026-08-04");
    expect(advance("2026-12-28", "weekly")).toBe("2027-01-04");
    expect(advance("2026-12-29", "biweekly")).toBe("2027-01-12");
    expect(advance("2026-02-20", "biweekly")).toBe("2026-03-06"); // 2026 Feb has 28 days
    expect(advance("2028-02-20", "biweekly")).toBe("2028-03-05"); // 2028 Feb has 29
  });

  it("clamps a month-end monthly charge to the last day of a short month", () => {
    expect(advance("2026-01-31", "monthly")).toBe("2026-02-28");
    expect(advance("2026-03-31", "monthly")).toBe("2026-04-30");
    expect(advance("2026-08-31", "monthly")).toBe("2026-09-30");
    expect(advance("2026-01-30", "monthly")).toBe("2026-02-28");
    expect(advance("2026-01-29", "monthly")).toBe("2026-02-28");
  });

  it("clamps Jan 31 to Feb 29 in a leap year", () => {
    expect(advance("2028-01-31", "monthly")).toBe("2028-02-29");
    expect(advance("2028-01-30", "monthly")).toBe("2028-02-29");
  });

  it("does not restore the original day after a clamp (clamping is not sticky)", () => {
    // Documented consequence of stepping from a date rather than a schedule.
    expect(advance(advance("2026-01-31", "monthly"), "monthly")).toBe("2026-03-28");
  });

  it("keeps ordinary mid-month days untouched", () => {
    expect(advance("2026-01-15", "monthly")).toBe("2026-02-15");
    expect(advance("2026-02-15", "monthly")).toBe("2026-03-15");
  });

  it("rolls the year over for monthly steps", () => {
    expect(advance("2026-12-15", "monthly")).toBe("2027-01-15");
    expect(advance("2026-12-31", "monthly")).toBe("2027-01-31");
  });

  it("steps quarterly by three calendar months, clamping as needed", () => {
    expect(advance("2026-01-31", "quarterly")).toBe("2026-04-30");
    expect(advance("2026-02-15", "quarterly")).toBe("2026-05-15");
    expect(advance("2026-11-30", "quarterly")).toBe("2027-02-28");
    expect(advance("2026-10-31", "quarterly")).toBe("2027-01-31");
  });

  it("steps yearly, clamping Feb 29 onto Feb 28", () => {
    expect(advance("2026-03-01", "yearly")).toBe("2027-03-01");
    expect(advance("2028-02-29", "yearly")).toBe("2029-02-28");
    expect(advance("2027-02-28", "yearly")).toBe("2028-02-28");
    expect(advance("2026-12-31", "yearly")).toBe("2027-12-31");
  });

  it("always returns a YYYY-MM-DD string", () => {
    for (const f of ["weekly", "biweekly", "monthly", "quarterly", "yearly"] as Freq[]) {
      expect(advance("2026-01-31", f)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("never moves backwards", () => {
    const starts = ["2026-01-31", "2026-02-28", "2026-12-31", "2028-02-29", "2026-06-15"];
    for (const s of starts) {
      for (const f of ["weekly", "biweekly", "monthly", "quarterly", "yearly"] as Freq[]) {
        expect(advance(s, f) > s).toBe(true);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// classifyKind
// ---------------------------------------------------------------------------

describe("classifyKind", () => {
  it("treats obligations as bills", () => {
    for (const c of [
      "Rent",
      "Mortgage",
      "Utilities",
      "Phone",
      "Insurance",
      "Loan",
      "Student Loan",
      "Childcare",
      "Taxes",
      "Medical",
    ]) {
      expect(classifyKind(c)).toBe("bill");
    }
  });

  it("treats everything else as a cancellable subscription", () => {
    for (const c of ["Entertainment", "Software", "Gym", "Food and Drink", "Shopping", ""]) {
      expect(classifyKind(c)).toBe("subscription");
    }
  });

  it("matches category names exactly, including case", () => {
    // Callers must feed canonical category strings; "rent" is not "Rent".
    expect(classifyKind("rent")).toBe("subscription");
    expect(classifyKind("Rent ")).toBe("subscription");
    expect(classifyKind("Rental Car")).toBe("subscription");
  });
});

// ---------------------------------------------------------------------------
// annualCost / monthlyCost
// ---------------------------------------------------------------------------

describe("annualCost", () => {
  it("multiplies by the number of periods in a year", () => {
    expect(annualCost(10, "weekly")).toBe(520);
    expect(annualCost(100, "biweekly")).toBe(2600);
    expect(annualCost(15.99, "monthly")).toBe(191.88);
    expect(annualCost(45, "quarterly")).toBe(180);
    expect(annualCost(99.99, "yearly")).toBe(99.99);
  });

  it("rounds to cents", () => {
    expect(annualCost(9.99, "weekly")).toBe(519.48);
    expect(annualCost(0.01, "weekly")).toBe(0.52);
    expect(annualCost(19.995, "monthly")).toBe(239.94);
  });

  it("handles zero", () => {
    expect(annualCost(0, "monthly")).toBe(0);
  });
});

describe("monthlyCost", () => {
  it("amortizes every frequency onto a month", () => {
    expect(monthlyCost(10, "weekly")).toBe(43.33); // 520 / 12
    expect(monthlyCost(100, "biweekly")).toBe(216.67); // 2600 / 12
    expect(monthlyCost(15.99, "monthly")).toBe(15.99);
    expect(monthlyCost(45, "quarterly")).toBe(15);
    expect(monthlyCost(120, "yearly")).toBe(10);
    expect(monthlyCost(99.99, "yearly")).toBe(8.33);
  });

  it("is exactly annualCost/12 rounded, not amount-rounded twice", () => {
    for (const f of ["weekly", "biweekly", "monthly", "quarterly", "yearly"] as Freq[]) {
      for (const amt of [7.77, 15.99, 1234.56]) {
        expect(monthlyCost(amt, f)).toBeCloseTo(annualCost(amt, f) / 12, 2);
      }
    }
  });

  it("a monthly charge round-trips through annual and back", () => {
    expect(monthlyCost(annualCost(15.99, "monthly") / 12, "monthly")).toBe(15.99);
  });
});

// ---------------------------------------------------------------------------
// detectRecurring — positives
// ---------------------------------------------------------------------------

describe("detectRecurring — finds real recurrences", () => {
  it("finds a clean monthly subscription", () => {
    const txs = everyPeriod("2026-02-15", "monthly", 6, "Netflix", 15.99, {
      category: "Entertainment",
      account_id: 7,
    });

    const [r, ...rest] = detectRecurring(txs, { direction: "debit", today: TODAY });

    expect(rest).toHaveLength(0);
    expect(r.key).toBe("NETFLIX");
    expect(r.merchant_name).toBe("Netflix");
    expect(r.frequency).toBe("monthly");
    expect(r.amount).toBe(15.99);
    expect(r.occurrences).toBe(6);
    expect(r.account_id).toBe(7);
    expect(r.category).toBe("Entertainment");
    expect(r.last_date).toBe("2026-07-15");
    expect(r.next_date).toBe("2026-08-15");
    expect(r.confidence).toBeGreaterThan(0.9);
    expect(r.confidence).toBeLessThanOrEqual(1);
  });

  it("finds a biweekly paycheck on the credit side", () => {
    const txs = everyNDays("2026-05-01", 14, 7, "ACME CORP DIRECT DEP", -2400);
    txs[3].amount = -2455.12; // overtime week

    const [r] = detectRecurring(txs, { direction: "credit", today: TODAY });

    expect(r.frequency).toBe("biweekly");
    expect(r.occurrences).toBe(7);
    expect(r.amount).toBe(2400); // absolute value of the median
    expect(r.last_date).toBe("2026-07-24");
    expect(r.next_date).toBe("2026-08-07");
    expect(r.confidence).toBeGreaterThan(0.9);
  });

  it("finds a weekly charge", () => {
    const txs = everyNDays("2026-06-01", 7, 9, "SQ *BLUE BOTTLE COFFEE", 5.75, {
      category: "Food and Drink",
    });

    const [r] = detectRecurring(txs, { direction: "debit", today: TODAY });

    expect(r.key).toBe("BLUE BOTTLE COFFEE");
    expect(r.frequency).toBe("weekly");
    expect(r.occurrences).toBe(9);
    expect(r.last_date).toBe("2026-07-27");
    expect(r.next_date).toBe("2026-08-03");
  });

  it("tolerates a few days of billing drift on a monthly charge", () => {
    const dates = [
      "2026-02-03",
      "2026-03-02",
      "2026-04-04",
      "2026-05-01",
      "2026-06-03",
      "2026-07-02",
    ];
    const txs = dates.map((d) => tx(d, "SPOTIFY USA", 11.99, { category: "Entertainment" }));

    const [r] = detectRecurring(txs, { direction: "debit", today: TODAY });
    expect(r.frequency).toBe("monthly");
    expect(r.confidence).toBeGreaterThan(0.5);
  });

  it("groups two spellings of the same merchant into one recurrence", () => {
    const spellings = [
      "PAYPAL *SPOTIFY 02/09",
      "Spotify",
      "PAYPAL *SPOTIFY 04/09",
      "Spotify",
      "Spotify",
      "Spotify",
    ];
    const txs = everyPeriod("2026-02-09", "monthly", 6, "placeholder", 11.99).map((t, i) => ({
      ...t,
      merchant_name: spellings[i],
      name: spellings[i],
    }));

    const found = detectRecurring(txs, { direction: "debit", today: TODAY });

    expect(found).toHaveLength(1);
    expect(found[0].key).toBe("SPOTIFY");
    expect(found[0].occurrences).toBe(6);
    // Four rows say "Spotify", two shout — the readable spelling wins.
    expect(found[0].merchant_name).toBe("Spotify");
  });

  it("uses the median amount, so one odd month does not move the estimate", () => {
    const txs = everyPeriod("2026-02-10", "monthly", 6, "CITY POWER", 90, {
      category: "Utilities",
    });
    txs[2].amount = 108; // a hot month, still within the 30% swing allowance

    const [r] = detectRecurring(txs, { direction: "debit", today: TODAY });
    expect(r.amount).toBe(90);
    expect(classifyKind(r.category)).toBe("bill");
  });

  it("rolls next_date forward past today when the last charge already landed", () => {
    // Last charge 2026-06-20; the 2026-07-20 occurrence is already in the past.
    const txs = everyPeriod("2026-02-20", "monthly", 5, "PLANET FITNESS", 24.99);

    const [r] = detectRecurring(txs, { direction: "debit", today: TODAY });
    expect(r.last_date).toBe("2026-06-20");
    expect(r.next_date).toBe("2026-08-20");
    expect(r.next_date >= TODAY).toBe(true);
  });

  it("sorts results by confidence, then by amount", () => {
    const clean = everyPeriod("2026-02-15", "monthly", 6, "NETFLIX", 15.99);
    const drifty = [
      "2026-03-01",
      "2026-04-04",
      "2026-04-30",
      "2026-06-03",
      "2026-07-01",
    ].map((d) => tx(d, "ADOBE CC", 59.99));

    const found = detectRecurring([...drifty, ...clean], { direction: "debit", today: TODAY });

    expect(found.map((r) => r.key)).toEqual(["NETFLIX", "ADOBE CC"]);
    expect(found[0].confidence).toBeGreaterThan(found[1].confidence);
  });

  it("breaks a confidence tie with the larger amount first", () => {
    const cheap = everyPeriod("2026-02-15", "monthly", 6, "SMALL SVC", 4.99);
    const pricey = everyPeriod("2026-02-15", "monthly", 6, "BIG SVC", 89.99);

    const found = detectRecurring([...cheap, ...pricey], {
      direction: "debit",
      today: TODAY,
    });

    expect(found[0].confidence).toBe(found[1].confidence);
    expect(found.map((r) => r.key)).toEqual(["BIG SVC", "SMALL SVC"]);
  });

  it("keeps the two directions separate", () => {
    const spend = everyPeriod("2026-02-15", "monthly", 6, "NETFLIX", 15.99);
    const income = everyNDays("2026-05-01", 14, 7, "ACME CORP DIRECT DEP", -2400);
    const all = [...spend, ...income];

    expect(detectRecurring(all, { direction: "debit", today: TODAY }).map((r) => r.key)).toEqual([
      "NETFLIX",
    ]);
    expect(detectRecurring(all, { direction: "credit", today: TODAY }).map((r) => r.key)).toEqual([
      "ACME CORP DIRECT DEP",
    ]);
  });

  it("falls back to name when merchant_name is null", () => {
    const txs = everyPeriod("2026-02-15", "monthly", 6, "x", 15.99).map((t) => ({
      ...t,
      merchant_name: null,
      name: "NETFLIX.COM",
    }));

    const [r] = detectRecurring(txs, { direction: "debit", today: TODAY });
    expect(r.key).toBe("NETFLIX COM");
  });
});

// ---------------------------------------------------------------------------
// detectRecurring — boundaries
// ---------------------------------------------------------------------------

describe("detectRecurring — period windows", () => {
  it("accepts the outer edge of the monthly window (35 days)", () => {
    const txs = everyNDays("2026-02-16", 35, 6, "GYM CO", 40);
    const [r] = detectRecurring(txs, { direction: "debit", today: TODAY });
    expect(r?.frequency).toBe("monthly");
  });

  it("rejects a 36-day cadence, which falls between monthly and quarterly", () => {
    const txs = everyNDays("2026-02-10", 36, 6, "GYM CO", 40);
    expect(detectRecurring(txs, { direction: "debit", today: TODAY })).toEqual([]);
  });

  it("accepts an 8-day cadence as weekly but rejects a 9-day one", () => {
    const eight = everyNDays("2026-06-04", 8, 6, "CORNER STORE", 12);
    expect(detectRecurring(eight, { direction: "debit", today: TODAY })[0]?.frequency).toBe(
      "weekly",
    );

    const nine = everyNDays("2026-06-01", 9, 6, "CORNER STORE", 12);
    expect(detectRecurring(nine, { direction: "debit", today: TODAY })).toEqual([]);
  });

  it("finds a quarterly bill", () => {
    const txs = everyPeriod("2025-10-05", "quarterly", 4, "WATER DISTRICT", 138.4, {
      category: "Utilities",
    });
    const [r] = detectRecurring(txs, { direction: "debit", today: TODAY });
    expect(r.frequency).toBe("quarterly");
    expect(r.last_date).toBe("2026-07-05");
    expect(r.next_date).toBe("2026-10-05");
  });

  it("finds a yearly renewal", () => {
    const txs = everyPeriod("2023-08-01", "yearly", 4, "DOMAIN REGISTRAR", 22, {
      category: "Software",
    });
    const [r] = detectRecurring(txs, { direction: "debit", today: TODAY });
    expect(r.frequency).toBe("yearly");
    expect(r.last_date).toBe("2026-08-01");
    expect(r.next_date).toBe("2027-08-01");
  });
});

// ---------------------------------------------------------------------------
// detectRecurring — negatives
// ---------------------------------------------------------------------------

describe("detectRecurring — rejects noise", () => {
  it("finds nothing in a stream of one-off and erratic purchases", () => {
    const oneOffs: TxLike[] = [
      ["2026-03-04", "SHELL OIL", 48.2],
      ["2026-03-19", "TARGET", 112.06],
      ["2026-04-02", "REI", 89],
      ["2026-04-27", "APPLE STORE", 1299],
      ["2026-05-11", "HOME DEPOT", 63.44],
      ["2026-06-08", "AIRBNB", 410],
      ["2026-07-19", "CVS PHARMACY", 22.15],
    ].map(([d, m, a]) => tx(d as string, m as string, a as number));

    // Two merchants that recur often but with no cadence and no stable price.
    const erratic: TxLike[] = [
      ["2026-03-02", "DOORDASH", 41.2],
      ["2026-03-05", "DOORDASH", 18.75],
      ["2026-04-21", "DOORDASH", 96.4],
      ["2026-05-02", "DOORDASH", 27.1],
      ["2026-07-14", "DOORDASH", 55.9],
      ["2026-03-11", "UBER TRIP", 12.3],
      ["2026-03-30", "UBER TRIP", 44.8],
      ["2026-06-01", "UBER TRIP", 9.15],
      ["2026-07-22", "UBER TRIP", 61.5],
    ].map(([d, m, a]) => tx(d as string, m as string, a as number));

    expect(
      detectRecurring([...oneOffs, ...erratic], { direction: "debit", today: TODAY }),
    ).toEqual([]);
  });

  it("rejects a merchant with only two charges", () => {
    const txs = everyPeriod("2026-06-12", "monthly", 2, "HULU", 17.99);
    expect(detectRecurring(txs, { direction: "debit", today: TODAY })).toEqual([]);
  });

  it("accepts the same merchant once a third charge appears", () => {
    const txs = everyPeriod("2026-05-12", "monthly", 3, "HULU", 17.99);
    const [r] = detectRecurring(txs, { direction: "debit", today: TODAY });
    expect(r.frequency).toBe("monthly");
    expect(r.occurrences).toBe(3);
  });

  it("honours an explicit minOccurrences", () => {
    const txs = everyPeriod("2026-05-12", "monthly", 3, "HULU", 17.99);
    expect(
      detectRecurring(txs, { direction: "debit", today: TODAY, minOccurrences: 4 }),
    ).toEqual([]);
    expect(
      detectRecurring(txs, { direction: "debit", today: TODAY, minOccurrences: 3 }),
    ).toHaveLength(1);
  });

  it("rejects a regular cadence with wildly varying amounts", () => {
    const txs = everyPeriod("2026-02-14", "monthly", 6, "AMAZON MKTP", 0);
    const amounts = [8.99, 412.5, 24, 903.1, 15.75, 267.4];
    txs.forEach((t, i) => (t.amount = amounts[i]));

    expect(detectRecurring(txs, { direction: "debit", today: TODAY })).toEqual([]);
  });

  it("still accepts a utility bill that swings within ~30%", () => {
    const txs = everyPeriod("2026-02-14", "monthly", 6, "CITY POWER", 0, {
      category: "Utilities",
    });
    const amounts = [92, 104, 88, 97, 110, 95];
    txs.forEach((t, i) => (t.amount = amounts[i]));

    const [r] = detectRecurring(txs, { direction: "debit", today: TODAY });
    expect(r.frequency).toBe("monthly");
    expect(r.amount).toBe(96);
  });

  it("rejects a dead subscription last seen long ago", () => {
    const txs = everyPeriod("2025-04-15", "monthly", 6, "OLD BOX SERVICE", 29.99);
    expect(txs[txs.length - 1].date).toBe("2025-09-15");
    expect(detectRecurring(txs, { direction: "debit", today: TODAY })).toEqual([]);
  });

  it("keeps a subscription alive through one skipped month but not three", () => {
    const alive = everyPeriod("2026-01-25", "monthly", 6, "LIVE SVC", 12);
    expect(alive[alive.length - 1].date).toBe("2026-06-25"); // 33 days ago
    expect(detectRecurring(alive, { direction: "debit", today: TODAY })).toHaveLength(1);

    const stale = everyPeriod("2025-11-25", "monthly", 6, "STALE SVC", 12);
    expect(stale[stale.length - 1].date).toBe("2026-04-25"); // 94 days ago > 30.44 * 2.5
    expect(detectRecurring(stale, { direction: "debit", today: TODAY })).toEqual([]);
  });

  it("rejects irregular gaps even when the amount never changes", () => {
    const dates = ["2026-03-02", "2026-04-01", "2026-05-20", "2026-06-04", "2026-07-16"];
    const txs = dates.map((d) => tx(d, "RANDOM SHOP", 25));
    expect(detectRecurring(txs, { direction: "debit", today: TODAY })).toEqual([]);
  });

  it("ignores transactions on the wrong side of zero", () => {
    const refunds = everyPeriod("2026-02-15", "monthly", 6, "NETFLIX", -15.99);
    expect(detectRecurring(refunds, { direction: "debit", today: TODAY })).toEqual([]);
  });

  it("ignores zero-amount rows entirely", () => {
    const txs = everyPeriod("2026-02-15", "monthly", 6, "FREE TRIAL", 0);
    expect(detectRecurring(txs, { direction: "debit", today: TODAY })).toEqual([]);
  });

  it("skips merchants whose normalized key is too short", () => {
    const txs = everyPeriod("2026-02-15", "monthly", 6, "AB", 15.99);
    expect(detectRecurring(txs, { direction: "debit", today: TODAY })).toEqual([]);
  });

  it("returns an empty array for an empty stream", () => {
    expect(detectRecurring([], { direction: "debit", today: TODAY })).toEqual([]);
    expect(detectRecurring([], { direction: "credit", today: TODAY })).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// detectRecurring — same-day duplicates
// ---------------------------------------------------------------------------

describe("detectRecurring — same-day duplicates", () => {
  it("does not read a double swipe as two periods", () => {
    const base = everyPeriod("2026-02-15", "monthly", 6, "NETFLIX", 15.99);
    const doubled = base.flatMap((t) => [t, { ...t, id: t.id + 1000, amount: 15.99 }]);

    const [r] = detectRecurring(doubled, { direction: "debit", today: TODAY });

    expect(r.frequency).toBe("monthly");
    expect(r.occurrences).toBe(6); // not 12
    expect(r.last_date).toBe("2026-07-15");
    expect(byKey(detectRecurring(base, { direction: "debit", today: TODAY }), "NETFLIX")!
      .confidence).toBe(r.confidence);
  });

  it("counts distinct days, not rows, against minOccurrences", () => {
    // Three rows, two distinct dates: not enough to be a recurrence.
    const txs = [
      tx("2026-06-15", "TACO TRUCK", 9),
      tx("2026-06-15", "TACO TRUCK", 9),
      tx("2026-07-15", "TACO TRUCK", 9),
    ];
    expect(detectRecurring(txs, { direction: "debit", today: TODAY })).toEqual([]);
  });

  it("keeps the first row of a duplicated day for amount purposes", () => {
    const txs = everyPeriod("2026-02-15", "monthly", 6, "NETFLIX", 15.99);
    // A same-day second swipe of a very different size must not shift the median.
    txs.push(tx("2026-07-15", "NETFLIX", 400));

    const [r] = detectRecurring(txs, { direction: "debit", today: TODAY });
    expect(r.amount).toBe(15.99);
    expect(r.occurrences).toBe(6);
  });

  it("is insensitive to the input ordering", () => {
    const txs = everyPeriod("2026-02-15", "monthly", 6, "NETFLIX", 15.99);
    const shuffled = [txs[4], txs[0], txs[5], txs[2], txs[1], txs[3]];

    const a = detectRecurring(txs, { direction: "debit", today: TODAY });
    const b = detectRecurring(shuffled, { direction: "debit", today: TODAY });
    expect(b).toEqual(a);
  });
});

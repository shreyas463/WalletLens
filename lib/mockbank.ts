/**
 * Sandbox bank provider.
 *
 * WalletLens is designed around Plaid, but Plaid's sandbox still needs API keys
 * and a network round-trip. This module generates the same *shape* of data
 * (institution -> accounts -> transactions, Plaid's sign convention) locally, so
 * the app is fully explorable offline. Swapping in the real thing means
 * replacing `generateItem` with a Plaid `/item/public_token/exchange` +
 * `/transactions/sync` call — nothing downstream of it knows the difference.
 */

export type MockAccount = {
  name: string;
  type: "depository" | "credit";
  subtype: "checking" | "savings" | "credit card";
  mask: string;
  current_balance: number;
  available_balance: number | null;
  credit_limit: number | null;
};

export type MockTx = {
  accountIndex: number;
  date: string;
  name: string;
  merchant_name: string | null;
  amount: number;
  category: string;
  pending: boolean;
};

export type Institution = {
  id: string;
  name: string;
  color: string;
  /** Which of the generated profile's account slots this institution provides. */
  accounts: MockAccount[];
};

// ---------------------------------------------------------------- seeded RNG

function makeRng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

function pick<T>(rng: () => number, xs: readonly T[]): T {
  return xs[Math.floor(rng() * xs.length)];
}

function jitter(rng: () => number, base: number, pct: number) {
  return Math.round(base * (1 + (rng() * 2 - 1) * pct) * 100) / 100;
}

function iso(d: Date) {
  return d.toISOString().slice(0, 10);
}

function addDays(d: Date, n: number) {
  return new Date(d.getTime() + n * 86_400_000);
}

/** Nudges weekend dates to the preceding Friday, the way ACH actually settles. */
function toBusinessDay(d: Date) {
  const day = d.getUTCDay();
  if (day === 0) return addDays(d, -2);
  if (day === 6) return addDays(d, -1);
  return d;
}

// ------------------------------------------------------------- institutions

export const INSTITUTIONS: { id: string; name: string; color: string }[] = [
  { id: "ins_chase", name: "Chase", color: "#2a78d6" },
  { id: "ins_bofa", name: "Bank of America", color: "#e34948" },
  { id: "ins_wells", name: "Wells Fargo", color: "#eda100" },
  { id: "ins_citi", name: "Citi", color: "#4a3aa7" },
  { id: "ins_capone", name: "Capital One", color: "#eb6834" },
  { id: "ins_ally", name: "Ally Bank", color: "#1baf7a" },
  { id: "ins_amex", name: "American Express", color: "#008300" },
  { id: "ins_schwab", name: "Charles Schwab", color: "#e87ba4" },
];

// ------------------------------------------------------------- merchant sets

const SUBSCRIPTIONS = [
  { name: "Netflix", amount: 22.99, freq: 30, category: "Subscriptions", day: 14 },
  { name: "Spotify", amount: 11.99, freq: 30, category: "Subscriptions", day: 3 },
  { name: "Amazon Prime", amount: 14.99, freq: 30, category: "Subscriptions", day: 22 },
  { name: "iCloud Storage", amount: 2.99, freq: 30, category: "Subscriptions", day: 8 },
  { name: "Planet Fitness", amount: 24.99, freq: 30, category: "Health & Fitness", day: 17 },
  { name: "ChatGPT Plus", amount: 20.0, freq: 30, category: "Subscriptions", day: 11 },
  { name: "NY Times", amount: 17.0, freq: 30, category: "Subscriptions", day: 26 },
  { name: "Adobe Creative Cloud", amount: 59.99, freq: 30, category: "Software", day: 6 },
  { name: "Hulu", amount: 18.99, freq: 30, category: "Subscriptions", day: 19 },
  { name: "Dropbox", amount: 119.88, freq: 365, category: "Software", day: 9 },
];

const BILLS = [
  { name: "Verizon Wireless", amount: 85.0, category: "Phone", day: 12, drift: 0.05 },
  { name: "Con Edison", amount: 132.0, category: "Utilities", day: 20, drift: 0.28 },
  { name: "Geico Insurance", amount: 148.0, category: "Insurance", day: 5, drift: 0.02 },
  { name: "Spectrum Internet", amount: 79.99, category: "Utilities", day: 15, drift: 0.01 },
];

const GROCERY = ["Whole Foods Market", "Trader Joe's", "Safeway", "Costco", "Kroger"];
const DINING = [
  "Chipotle", "Sweetgreen", "Starbucks", "Blue Bottle Coffee", "Shake Shack",
  "Joe's Pizza", "Panera Bread", "Thai Basil", "Halal Guys", "Dunkin'",
];
const SHOPPING = ["Amazon", "Target", "Uniqlo", "Best Buy", "Nike", "IKEA", "Sephora"];
const TRANSPORT = ["Uber", "Lyft", "Shell", "Chevron", "MTA Metrocard", "Citi Bike"];
const ENTERTAINMENT = ["AMC Theatres", "Steam Games", "Ticketmaster", "Barnes & Noble"];

// ------------------------------------------------------------------ profile

export type ProfileSeed = {
  seed: number;
  /** Gross pay per paycheck, biweekly. */
  paycheck: number;
  employer: string;
  rent: number;
  months: number;
};

export function defaultProfile(seed: number): ProfileSeed {
  const rng = makeRng(seed);
  return {
    seed,
    paycheck: Math.round((2400 + rng() * 1400) / 10) * 10,
    employer: pick(rng, ["Northwind Systems", "Acme Corp", "Vertex Labs", "Blue Harbor Inc"]),
    rent: Math.round((1650 + rng() * 900) / 25) * 25,
    months: 9,
  };
}

export function accountsFor(institutionId: string, seed: number): MockAccount[] {
  const rng = makeRng(seed + institutionId.length * 7919);
  const isCardIssuer = institutionId === "ins_amex" || institutionId === "ins_capone";
  const mask = () => String(Math.floor(rng() * 9000) + 1000);

  if (isCardIssuer) {
    const limit = Math.round((4000 + rng() * 8000) / 500) * 500;
    const bal = Math.round((limit * (0.08 + rng() * 0.22)) * 100) / 100;
    return [
      {
        name: institutionId === "ins_amex" ? "Blue Cash Everyday" : "Quicksilver Card",
        type: "credit",
        subtype: "credit card",
        mask: mask(),
        current_balance: bal,
        available_balance: Math.round((limit - bal) * 100) / 100,
        credit_limit: limit,
      },
    ];
  }

  const checking = Math.round((1200 + rng() * 4200) * 100) / 100;
  const savings = Math.round((3000 + rng() * 14000) * 100) / 100;
  const cardLimit = Math.round((3000 + rng() * 7000) / 500) * 500;
  const cardBal = Math.round(cardLimit * (0.05 + rng() * 0.25) * 100) / 100;

  return [
    {
      name: "Everyday Checking",
      type: "depository",
      subtype: "checking",
      mask: mask(),
      current_balance: checking,
      available_balance: checking,
      credit_limit: null,
    },
    {
      name: "Growth Savings",
      type: "depository",
      subtype: "savings",
      mask: mask(),
      current_balance: savings,
      available_balance: savings,
      credit_limit: null,
    },
    {
      name: "Rewards Card",
      type: "credit",
      subtype: "credit card",
      mask: mask(),
      current_balance: cardBal,
      available_balance: Math.round((cardLimit - cardBal) * 100) / 100,
      credit_limit: cardLimit,
    },
  ];
}

/**
 * Builds a transaction history for one connected institution.
 *
 * `slot` staggers which recurring merchants land on which institution, so
 * connecting a second bank adds new subscriptions rather than duplicating the
 * first bank's.
 */
export function generateTransactions(
  accounts: MockAccount[],
  profile: ProfileSeed,
  slot: number,
  today = new Date(),
): MockTx[] {
  const rng = makeRng(profile.seed + slot * 104729);
  const txs: MockTx[] = [];

  const checkingIdx = accounts.findIndex((a) => a.subtype === "checking");
  const savingsIdx = accounts.findIndex((a) => a.subtype === "savings");
  const cardIdx = accounts.findIndex((a) => a.subtype === "credit card");
  const spendIdx = cardIdx >= 0 ? cardIdx : checkingIdx >= 0 ? checkingIdx : 0;
  const billIdx = checkingIdx >= 0 ? checkingIdx : spendIdx;

  const start = addDays(today, -profile.months * 30);
  const startMonth = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1));
  const monthCount = profile.months + 1;

  const push = (t: MockTx) => {
    if (t.date <= iso(today) && t.date >= iso(start)) txs.push(t);
  };

  // --- income: biweekly direct deposit (only on the bank holding checking)
  if (checkingIdx >= 0 && slot === 0) {
    let d = toBusinessDay(new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 6)));
    while (d <= today) {
      push({
        accountIndex: checkingIdx,
        date: iso(toBusinessDay(d)),
        name: `${profile.employer.toUpperCase()} DIRECT DEP`,
        merchant_name: profile.employer,
        amount: -jitter(rng, profile.paycheck, 0.02),
        category: "Income",
        pending: false,
      });
      d = addDays(d, 14);
    }
  }

  // --- rent, monthly on the 1st
  if (slot === 0 && checkingIdx >= 0) {
    for (let m = 0; m < monthCount; m++) {
      const d = new Date(Date.UTC(startMonth.getUTCFullYear(), startMonth.getUTCMonth() + m, 1));
      push({
        accountIndex: checkingIdx,
        date: iso(d),
        name: "HARBORVIEW PROPERTIES RENT",
        merchant_name: "Harborview Properties",
        amount: profile.rent,
        category: "Rent",
        pending: false,
      });
    }
  }

  // --- automatic savings transfer
  if (savingsIdx >= 0 && checkingIdx >= 0) {
    const amt = Math.round((200 + rng() * 400) / 25) * 25;
    for (let m = 0; m < monthCount; m++) {
      const d = new Date(Date.UTC(startMonth.getUTCFullYear(), startMonth.getUTCMonth() + m, 10));
      push({
        accountIndex: savingsIdx,
        date: iso(d),
        name: "AUTOMATIC SAVINGS TRANSFER",
        merchant_name: "Transfer to Savings",
        amount: -amt,
        category: "Transfer",
        pending: false,
      });
    }
  }

  // --- subscriptions: each bank gets a different slice of the catalog
  const subs = SUBSCRIPTIONS.filter((_, i) => i % 2 === slot % 2);
  for (const s of subs) {
    if (s.freq >= 365) {
      // annual charge: place one, plus one a year earlier if history reaches back
      const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 2, s.day));
      push({
        accountIndex: spendIdx,
        date: iso(d),
        name: `${s.name.toUpperCase()} ANNUAL`,
        merchant_name: s.name,
        amount: s.amount,
        category: s.category,
        pending: false,
      });
      continue;
    }
    for (let m = 0; m < monthCount; m++) {
      const base = new Date(Date.UTC(startMonth.getUTCFullYear(), startMonth.getUTCMonth() + m, s.day));
      // real billing drifts a day or so
      const d = addDays(base, Math.floor(rng() * 3) - 1);
      push({
        accountIndex: spendIdx,
        date: iso(d),
        name: s.name.toUpperCase(),
        merchant_name: s.name,
        amount: s.amount,
        category: s.category,
        pending: false,
      });
    }
  }

  // --- bills, on the checking account
  if (slot === 0) {
    for (const b of BILLS) {
      for (let m = 0; m < monthCount; m++) {
        const base = new Date(Date.UTC(startMonth.getUTCFullYear(), startMonth.getUTCMonth() + m, b.day));
        const d = toBusinessDay(addDays(base, Math.floor(rng() * 3) - 1));
        push({
          accountIndex: billIdx,
          date: iso(d),
          name: `${b.name.toUpperCase()} AUTOPAY`,
          merchant_name: b.name,
          amount: jitter(rng, b.amount, b.drift),
          category: b.category,
          pending: false,
        });
      }
    }
  }

  // --- everyday discretionary spend
  const buckets: [readonly string[], string, number, number][] = [
    [GROCERY, "Groceries", 9, 78],
    [DINING, "Dining", 22, 21],
    [SHOPPING, "Shopping", 6, 62],
    [TRANSPORT, "Transportation", 11, 27],
    [ENTERTAINMENT, "Entertainment", 2, 44],
  ];

  for (const [merchants, category, perMonth, avg] of buckets) {
    const total = Math.round(perMonth * monthCount * (0.8 + rng() * 0.4));
    for (let i = 0; i < total; i++) {
      const dayOffset = Math.floor(rng() * profile.months * 30);
      const d = addDays(start, dayOffset);
      const merchant = pick(rng, merchants);
      push({
        accountIndex: spendIdx,
        date: iso(d),
        name: merchant.toUpperCase(),
        merchant_name: merchant,
        amount: Math.max(3, jitter(rng, avg, 0.65)),
        category,
        pending: false,
      });
    }
  }

  // --- credit card payment from checking
  if (cardIdx >= 0 && checkingIdx >= 0) {
    for (let m = 1; m < monthCount; m++) {
      const d = new Date(Date.UTC(startMonth.getUTCFullYear(), startMonth.getUTCMonth() + m, 24));
      const amt = Math.round((450 + rng() * 700) * 100) / 100;
      push({
        accountIndex: checkingIdx,
        date: iso(d),
        name: "CREDIT CARD AUTOPAY",
        merchant_name: "Card Payment",
        amount: amt,
        category: "Credit Card Payment",
        pending: false,
      });
    }
  }

  // --- a couple of pending charges at the very edge of the window
  for (let i = 0; i < 2; i++) {
    const merchant = pick(rng, DINING);
    push({
      accountIndex: spendIdx,
      date: iso(addDays(today, -i)),
      name: merchant.toUpperCase(),
      merchant_name: merchant,
      amount: Math.max(4, jitter(rng, 26, 0.6)),
      category: "Dining",
      pending: true,
    });
  }

  return txs.sort((a, b) => b.date.localeCompare(a.date));
}

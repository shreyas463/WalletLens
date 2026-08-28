import { query, transaction } from "./db";
import { todayIso } from "./format";
import {
  detectRecurring,
  normalizeMerchant,
  annualCost,
  classifyKind,
  type TxLike,
  type Freq,
} from "./recurrence";

/**
 * Categories that represent the user's own money moving between their own
 * accounts. Neither direction counts: the debit leg is not a subscription and
 * the credit leg is not income. Both filters read this one set so they can't
 * drift apart.
 */
const INTERNAL = new Set(["Transfer", "Credit Card Payment"]);

/**
 * Re-derives subscriptions, paydays, and alerts from the user's transactions.
 *
 * Runs after any connect/import and on demand. It is idempotent: detections are
 * upserted by merchant, and anything the user has explicitly changed (ignored a
 * subscription, marked one manually, renamed a category) survives the rerun.
 * Detections the engine no longer produces are marked cancelled rather than
 * left active with a frozen next_date.
 */
export async function syncInsights(userId: number) {
  const txs = await query<TxLike>(
    `SELECT id, account_id, to_char(date,'YYYY-MM-DD') AS date, name, merchant_name,
            amount, COALESCE(user_category, category) AS category
       FROM transactions
      WHERE user_id = $1 AND NOT pending
      ORDER BY date ASC`,
    [userId],
  );

  const today = todayIso();

  // ---- subscriptions -------------------------------------------------
  // Rent, card payments and internal transfers are recurring but they are not
  // subscriptions; they show up under upcoming payments instead.
  const EXCLUDED = new Set([...INTERNAL, "Income"]);
  const subs = detectRecurring(
    txs.filter((t) => !EXCLUDED.has(t.category)),
    { direction: "debit", today },
  );

  const newlyDetected: { merchant: string; amount: number; freq: Freq }[] = [];

  // ---- paydays -------------------------------------------------------
  // Money moving between the user's own accounts is not income. The debit side
  // already excludes transfers and card payments; the credit side has to
  // exclude the same set or the other leg of a card payment reads as a salary.
  const income = txs.filter((t) => t.amount < 0 && !INTERNAL.has(t.category));
  const pays = detectRecurring(income, { direction: "credit", today, minOccurrences: 3 });

  // One transaction for the whole derivation: a failure part-way through used to
  // leave subscriptions rewritten but paydays stale, and the reconcile pass below
  // must not be visible before the upserts it is reconciling against.
  await transaction(async (c) => {
    for (const s of subs) {
      const kind = classifyKind(s.category);
      // Single upsert rather than SELECT-then-INSERT: two concurrent syncs both
      // saw "not found" and the second lost to UNIQUE(user_id, merchant_name),
      // aborting the run. status and source are deliberately not in the SET list
      // so an ignored subscription stays ignored and a manual one stays manual.
      const res = await c.query(
        `INSERT INTO subscriptions
           (user_id, account_id, merchant_name, amount, frequency, category,
            last_date, next_date, occurrences, confidence, source, kind)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'detected',$11)
         ON CONFLICT (user_id, merchant_name) DO UPDATE
           SET amount = EXCLUDED.amount, frequency = EXCLUDED.frequency,
               last_date = EXCLUDED.last_date, next_date = EXCLUDED.next_date,
               occurrences = EXCLUDED.occurrences, confidence = EXCLUDED.confidence,
               account_id = EXCLUDED.account_id, kind = EXCLUDED.kind
         RETURNING (xmax = 0) AS inserted`,
        [userId, s.account_id, s.merchant_name, s.amount, s.frequency, s.category,
         s.last_date, s.next_date, s.occurrences, s.confidence, kind],
      );

      // xmax = 0 distinguishes a fresh INSERT from a DO UPDATE, so the "new
      // subscription" alert fires exactly once per merchant.
      if (res.rows[0]?.inserted && kind === "subscription") {
        newlyDetected.push({ merchant: s.merchant_name, amount: s.amount, freq: s.frequency });
      }
    }

    // Reconcile: a subscription the detector no longer emits has stopped
    // recurring (detectRecurring drops a group once it is more than ~2.5 periods
    // stale). Without this the row kept status='active' forever, so a cancelled
    // Netflix went on inflating the "$X/mo" tile and kept getting projected into
    // the upcoming calendar off a frozen next_date. Only detected rows are
    // reaped — manual entries are the user's to manage.
    const liveMerchants = subs.map((s) => s.merchant_name);
    await c.query(
      `UPDATE subscriptions
          SET status = 'cancelled'
        WHERE user_id = $1
          AND source = 'detected'
          AND status = 'active'
          AND NOT (merchant_name = ANY($2::text[]))`,
      [userId, liveMerchants],
    );

    for (const p of pays) {
      await c.query(
        `INSERT INTO paydays (user_id, source, amount, frequency, last_date, next_date, occurrences, confidence)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (user_id, source) DO UPDATE
           SET amount = EXCLUDED.amount, frequency = EXCLUDED.frequency,
               last_date = EXCLUDED.last_date, next_date = EXCLUDED.next_date,
               occurrences = EXCLUDED.occurrences, confidence = EXCLUDED.confidence`,
        [userId, p.merchant_name, p.amount, p.frequency, p.last_date, p.next_date, p.occurrences, p.confidence],
      );
    }

    // Same reasoning as subscriptions: a job you left stops being detected, and
    // a stale payday would keep inflating "Coming in" and the 30-day runway.
    await c.query(
      `UPDATE paydays SET status = 'cancelled'
        WHERE user_id = $1 AND status = 'active'
          AND NOT (source = ANY($2::text[]))`,
      [userId, pays.map((p) => p.merchant_name)],
    );
  });

  await generateNotifications(userId, newlyDetected, txs, today);

  return { subscriptions: subs.length, paydays: pays.length };
}

async function addNotification(
  userId: number,
  type: string,
  title: string,
  body: string,
  refKey: string,
) {
  await query(
    `INSERT INTO notifications (user_id, type, title, body, ref_key)
     VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (user_id, ref_key) DO NOTHING`,
    [userId, type, title, body, refKey],
  );
}

const money = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD" });

async function generateNotifications(
  userId: number,
  newSubs: { merchant: string; amount: number; freq: Freq }[],
  txs: TxLike[],
  today: string,
) {
  for (const s of newSubs) {
    await addNotification(
      userId,
      "new_subscription",
      `New subscription detected: ${s.merchant}`,
      `${money(s.amount)} ${s.freq} — about ${money(annualCost(s.amount, s.freq))} a year.`,
      `new_sub:${s.merchant}`,
    );
  }

  // Upcoming charges inside the next 5 days.
  const soon = await query<{ merchant_name: string; amount: number; next_date: string }>(
    `SELECT merchant_name, amount, to_char(next_date,'YYYY-MM-DD') AS next_date
       FROM subscriptions
      WHERE user_id = $1 AND status = 'active'
        AND next_date BETWEEN CURRENT_DATE AND CURRENT_DATE + INTERVAL '5 days'`,
    [userId],
  );
  for (const s of soon) {
    await addNotification(
      userId,
      "upcoming_payment",
      `${s.merchant_name} charges soon`,
      `${money(s.amount)} is scheduled for ${s.next_date}.`,
      `upcoming:${s.merchant_name}:${s.next_date}`,
    );
  }

  // Payday inside the next 5 days.
  const pay = await query<{ source: string; amount: number; next_date: string }>(
    `SELECT source, amount, to_char(next_date,'YYYY-MM-DD') AS next_date
       FROM paydays
      WHERE user_id = $1 AND status = 'active'
        AND next_date BETWEEN CURRENT_DATE AND CURRENT_DATE + INTERVAL '5 days'`,
    [userId],
  );
  for (const p of pay) {
    await addNotification(
      userId,
      "payday",
      "Payday is coming up",
      `${money(p.amount)} from ${p.source} expected ${p.next_date}.`,
      `payday:${p.source}:${p.next_date}`,
    );
  }

  // Unusual spend: a charge in the last 14 days more than 3x the user's typical
  // charge at that merchant, judged against at least 4 prior visits.
  const recent = txs.filter(
    (t) => t.amount > 0 && Date.parse(today) - Date.parse(t.date) <= 14 * 86_400_000,
  );
  const byMerchant = new Map<string, number[]>();
  for (const t of txs) {
    if (t.amount <= 0) continue;
    const k = normalizeMerchant(t.merchant_name ?? t.name);
    const arr = byMerchant.get(k);
    if (arr) arr.push(t.amount);
    else byMerchant.set(k, [t.amount]);
  }

  for (const t of recent) {
    const k = normalizeMerchant(t.merchant_name ?? t.name);
    const hist = byMerchant.get(k);
    if (!hist || hist.length < 5) continue;
    const sorted = [...hist].sort((a, b) => a - b);
    const med = sorted[Math.floor(sorted.length / 2)];
    if (med > 0 && t.amount > med * 3 && t.amount - med > 40) {
      await addNotification(
        userId,
        "unusual_transaction",
        `Unusual charge at ${t.merchant_name ?? t.name}`,
        `${money(t.amount)} on ${t.date} — you normally spend about ${money(med)} here.`,
        `unusual:${t.id}`,
      );
    }
  }
}

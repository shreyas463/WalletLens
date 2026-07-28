/**
 * Integration tests for the derivation layer, against a real Postgres.
 *
 * These cover invariants that unit tests structurally cannot: they involve SQL
 * (upsert conflict targets, the reconcile UPDATE, join scoping) and only break
 * when the database disagrees with the code. Each test owns a throwaway user
 * and deletes it afterwards, so the suite is safe to run against a dev database.
 *
 * Skips itself when Postgres is unreachable so `npm test` stays green on a
 * machine without a database.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { pool, query, queryOne } from "@/lib/db";
import { syncInsights } from "@/lib/sync";

let dbAvailable = false;
const userIds: number[] = [];

beforeAll(async () => {
  try {
    await query("SELECT 1");
    dbAvailable = true;
  } catch {
    dbAvailable = false;
  }
});

afterAll(async () => {
  if (dbAvailable && userIds.length) {
    await query("DELETE FROM users WHERE id = ANY($1::bigint[])", [userIds]);
  }
  await pool.end().catch(() => {});
});

const d = (offsetDays: number) => {
  const t = new Date(Date.now() - offsetDays * 86_400_000);
  return t.toISOString().slice(0, 10);
};

/** Creates an isolated user with one account, returning both ids. */
async function makeUser(tag: string) {
  const [u] = await query<{ id: number }>(
    "INSERT INTO users (email, password_hash, name) VALUES ($1,'x',$2) RETURNING id",
    [`test-${tag}-${process.pid}-${userIds.length}@example.invalid`, `Test ${tag}`],
  );
  userIds.push(u.id);
  const [item] = await query<{ id: number }>(
    `INSERT INTO items (user_id, institution_id, institution_name)
     VALUES ($1,$2,'Test Bank') RETURNING id`,
    [u.id, `ins_test_${tag}_${u.id}`],
  );
  const [acct] = await query<{ id: number }>(
    `INSERT INTO accounts (user_id, item_id, name, type, subtype, mask, current_balance)
     VALUES ($1,$2,'Test Checking','depository','checking','0001',100) RETURNING id`,
    [u.id, item.id],
  );
  return { userId: u.id, accountId: acct.id };
}

/** Inserts `count` monthly charges ending `endOffsetDays` ago. */
async function seedMonthly(
  userId: number,
  accountId: number,
  merchant: string,
  amount: number,
  count: number,
  endOffsetDays = 2,
) {
  for (let i = 0; i < count; i++) {
    await query(
      `INSERT INTO transactions (user_id, account_id, date, name, merchant_name, amount, category)
       VALUES ($1,$2,$3::date,$4,$4,$5,'Subscriptions')`,
      [userId, accountId, d(endOffsetDays + i * 30), merchant, amount],
    );
  }
}

describe.runIf(process.env.VITEST_DB !== "off")("syncInsights against Postgres", () => {
  it("detects a clean monthly subscription", async () => {
    if (!dbAvailable) return;
    const { userId, accountId } = await makeUser("detect");
    await seedMonthly(userId, accountId, "Testflix", 12.99, 6);

    await syncInsights(userId);

    const row = await queryOne<{ merchant_name: string; status: string; amount: number }>(
      "SELECT merchant_name, status, amount::float8 AS amount FROM subscriptions WHERE user_id = $1",
      [userId],
    );
    expect(row).toMatchObject({ merchant_name: "Testflix", status: "active", amount: 12.99 });
  });

  it("is idempotent — a second run neither duplicates nor errors", async () => {
    if (!dbAvailable) return;
    const { userId, accountId } = await makeUser("idem");
    await seedMonthly(userId, accountId, "Testify", 5.5, 6);

    await syncInsights(userId);
    await syncInsights(userId);
    await syncInsights(userId);

    const rows = await query("SELECT id FROM subscriptions WHERE user_id = $1", [userId]);
    expect(rows).toHaveLength(1);
  });

  it("survives concurrent syncs without hitting the unique constraint", async () => {
    if (!dbAvailable) return;
    const { userId, accountId } = await makeUser("race");
    await seedMonthly(userId, accountId, "Raceflix", 8.25, 6);

    // The old SELECT-then-INSERT lost this race with a duplicate-key error.
    await expect(
      Promise.all([syncInsights(userId), syncInsights(userId), syncInsights(userId)]),
    ).resolves.toBeDefined();

    const rows = await query("SELECT id FROM subscriptions WHERE user_id = $1", [userId]);
    expect(rows).toHaveLength(1);
  });

  it("marks a subscription cancelled once the charges stop", async () => {
    if (!dbAvailable) return;
    const { userId, accountId } = await makeUser("stale");
    await seedMonthly(userId, accountId, "Goneflix", 20, 6);
    await syncInsights(userId);
    expect(
      (await queryOne<{ status: string }>(
        "SELECT status FROM subscriptions WHERE user_id = $1",
        [userId],
      ))?.status,
    ).toBe("active");

    // Cancellation looks like "the charges simply stopped".
    await query(
      "DELETE FROM transactions WHERE user_id = $1 AND date > CURRENT_DATE - INTERVAL '4 months'",
      [userId],
    );
    await syncInsights(userId);

    expect(
      (await queryOne<{ status: string }>(
        "SELECT status FROM subscriptions WHERE user_id = $1",
        [userId],
      ))?.status,
    ).toBe("cancelled");
  });

  it("never reactivates a subscription the user ignored", async () => {
    if (!dbAvailable) return;
    const { userId, accountId } = await makeUser("ignored");
    await seedMonthly(userId, accountId, "Ignoreflix", 9, 6);
    await syncInsights(userId);

    await query("UPDATE subscriptions SET status = 'ignored' WHERE user_id = $1", [userId]);
    await syncInsights(userId);

    expect(
      (await queryOne<{ status: string }>(
        "SELECT status FROM subscriptions WHERE user_id = $1",
        [userId],
      ))?.status,
    ).toBe("ignored");
  });

  it("leaves manually added subscriptions alone when reconciling", async () => {
    if (!dbAvailable) return;
    const { userId, accountId } = await makeUser("manual");
    await seedMonthly(userId, accountId, "Realflix", 7, 6);
    await query(
      `INSERT INTO subscriptions
         (user_id, merchant_name, amount, frequency, last_date, next_date, source, status, kind)
       VALUES ($1,'Handmade',4.99,'monthly',CURRENT_DATE,CURRENT_DATE + 30,'manual','active','subscription')`,
      [userId],
    );

    // The detector never produces "Handmade", so a reconcile that only checked
    // "did this run emit it?" would wrongly cancel the user's own entry.
    await syncInsights(userId);

    expect(
      (await queryOne<{ status: string }>(
        "SELECT status FROM subscriptions WHERE user_id = $1 AND merchant_name = 'Handmade'",
        [userId],
      ))?.status,
    ).toBe("active");
  });

  it("does not book internal transfers or card payments as income", async () => {
    if (!dbAvailable) return;
    const { userId, accountId } = await makeUser("income");

    // Negative amount = money in. Both categories are the user's own money
    // moving between their own accounts, so neither is a paycheck.
    for (const category of ["Transfer", "Credit Card Payment"]) {
      for (let i = 0; i < 6; i++) {
        await query(
          `INSERT INTO transactions (user_id, account_id, date, name, merchant_name, amount, category)
           VALUES ($1,$2,$3::date,$4,$4,-500,$5)`,
          [userId, accountId, d(2 + i * 14), `Internal ${category}`, category],
        );
      }
    }

    await syncInsights(userId);

    const paydays = await query("SELECT source FROM paydays WHERE user_id = $1", [userId]);
    expect(paydays).toHaveLength(0);
  });

  it("still detects a genuine biweekly paycheck", async () => {
    if (!dbAvailable) return;
    const { userId, accountId } = await makeUser("payday");
    for (let i = 0; i < 8; i++) {
      await query(
        `INSERT INTO transactions (user_id, account_id, date, name, merchant_name, amount, category)
         VALUES ($1,$2,$3::date,'ACME PAYROLL','Acme Payroll',-2400,'Income')`,
        [userId, accountId, d(3 + i * 14)],
      );
    }

    await syncInsights(userId);

    const [p] = await query<{ source: string; frequency: string }>(
      "SELECT source, frequency FROM paydays WHERE user_id = $1 AND status = 'active'",
      [userId],
    );
    expect(p).toMatchObject({ source: "Acme Payroll", frequency: "biweekly" });
  });
});

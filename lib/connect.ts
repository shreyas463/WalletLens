import { transaction } from "./db";
import {
  INSTITUTIONS,
  accountsFor,
  defaultProfile,
  generateTransactions,
} from "./mockbank";
import { syncInsights } from "./sync";

/**
 * Links an institution to a user: creates the item, its accounts, and its
 * transaction history, then re-derives insights.
 *
 * This is the seam where Plaid would go. Everything below the `generate*` calls
 * is provider-agnostic persistence.
 */
export async function connectInstitution(userId: number, institutionId: string) {
  const inst = INSTITUTIONS.find((i) => i.id === institutionId);
  if (!inst) throw new Error(`Unknown institution: ${institutionId}`);

  const inserted = await transaction(async (c) => {
    // Serialize per user so the slot count below is stable. Without this, two
    // concurrent connects both read the same COUNT(*), and since mockbank keys
    // its generator off (seed, slot) they would produce byte-identical
    // transaction sets for two different institutions.
    await c.query("SELECT pg_advisory_xact_lock($1)", [userId]);

    const countRes = await c.query("SELECT COUNT(*)::int AS n FROM items WHERE user_id = $1", [userId]);
    const slot: number = countRes.rows[0].n;

    // ON CONFLICT rather than a preceding SELECT: the unique index is the real
    // guard, and an empty return means someone else linked this bank first.
    const itemRes = await c.query(
      `INSERT INTO items (user_id, institution_id, institution_name, logo_color)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT (user_id, institution_id) DO NOTHING
       RETURNING id`,
      [userId, inst.id, inst.name, inst.color],
    );
    if (!itemRes.rowCount) return { alreadyLinked: true, accounts: 0, transactions: 0 };

    const itemId: number = itemRes.rows[0].id;

    const profile = defaultProfile(userId * 1013 + 17);
    const mockAccounts = accountsFor(inst.id, userId);

    const accountIds: number[] = [];
    for (const a of mockAccounts) {
      const r = await c.query(
        `INSERT INTO accounts
           (user_id, item_id, name, type, subtype, mask, current_balance, available_balance, credit_limit)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
        [userId, itemId, a.name, a.type, a.subtype, a.mask,
         a.current_balance, a.available_balance, a.credit_limit],
      );
      accountIds.push(r.rows[0].id);
    }

    const txs = generateTransactions(mockAccounts, profile, slot);

    // Batched multi-row insert — a few thousand single INSERTs would make the
    // connect flow feel broken.
    const CHUNK = 500;
    for (let i = 0; i < txs.length; i += CHUNK) {
      const chunk = txs.slice(i, i + CHUNK);
      const values: unknown[] = [];
      const rows = chunk.map((t, j) => {
        const b = j * 8;
        values.push(userId, accountIds[t.accountIndex], t.date, t.name,
                    t.merchant_name, t.amount, t.category, t.pending);
        return `($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6},$${b + 7},$${b + 8})`;
      });
      await c.query(
        `INSERT INTO transactions
           (user_id, account_id, date, name, merchant_name, amount, category, pending)
         VALUES ${rows.join(",")}`,
        values,
      );
    }

    return { alreadyLinked: false, accounts: accountIds.length, transactions: txs.length };
  });

  if (!inserted.alreadyLinked) await syncInsights(userId);
  return { institution: inst.name, ...inserted };
}

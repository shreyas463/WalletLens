import { query, queryOne, transaction } from "./db";
import { encrypt, decrypt } from "./crypto";
import { plaid, mapCategory, mapAccount, institutionColor } from "./plaid";
import { syncInsights } from "./sync";
import type { Transaction as PlaidTransaction } from "plaid";

/**
 * Linking a real financial institution through Plaid, and keeping it in sync.
 *
 * Flow: the browser opens Plaid Link with a short-lived link_token, the user
 * authenticates with their bank directly (their credentials never touch this
 * server), and Link returns a public_token. That is exchanged here for a
 * long-lived access_token, which is encrypted before it is stored.
 */

/** Exchanges the public token from Plaid Link and imports the Item. */
export async function exchangePublicToken(userId: number, publicToken: string) {
  const client = plaid();

  const exchange = await client.itemPublicTokenExchange({ public_token: publicToken });
  const accessToken = exchange.data.access_token;
  const plaidItemId = exchange.data.item_id;

  // Reject a re-link of an Item this user already has before writing anything.
  const existing = await queryOne<{ id: number }>(
    "SELECT id FROM items WHERE plaid_item_id = $1 AND user_id = $2",
    [plaidItemId, userId],
  );
  if (existing) return { alreadyLinked: true, institution: null, accounts: 0, transactions: 0 };

  const [accountsRes, itemRes] = await Promise.all([
    client.accountsGet({ access_token: accessToken }),
    client.itemGet({ access_token: accessToken }),
  ]);

  const institutionId = itemRes.data.item.institution_id ?? "unknown";
  let institutionName = "Bank";
  if (itemRes.data.item.institution_id) {
    try {
      const inst = await client.institutionsGetById({
        institution_id: itemRes.data.item.institution_id,
        country_codes: countryCodes(),
      });
      institutionName = inst.data.institution.name;
    } catch {
      // Institution metadata is cosmetic; a failure here must not lose the link.
    }
  }

  const itemId = await transaction(async (c) => {
    const res = await c.query(
      `INSERT INTO items (user_id, institution_id, institution_name, logo_color,
                          plaid_item_id, access_token)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (plaid_item_id) DO NOTHING
       RETURNING id`,
      [
        userId,
        institutionId,
        institutionName,
        institutionColor(institutionId),
        plaidItemId,
        encrypt(accessToken),
      ],
    );
    if (!res.rowCount) return null;
    const id: number = res.rows[0].id;

    for (const a of accountsRes.data.accounts) {
      const m = mapAccount(a);
      await c.query(
        `INSERT INTO accounts (user_id, item_id, name, type, subtype, mask,
                               current_balance, available_balance, credit_limit, plaid_account_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT (plaid_account_id) DO NOTHING`,
        [userId, id, m.name, m.type, m.subtype, m.mask,
         m.current_balance, m.available_balance, m.credit_limit, m.plaid_account_id],
      );
    }
    return id;
  });

  if (itemId === null) {
    return { alreadyLinked: true, institution: institutionName, accounts: 0, transactions: 0 };
  }

  const imported = await syncTransactions(userId, itemId);
  await syncInsights(userId);

  return {
    alreadyLinked: false,
    institution: institutionName,
    accounts: accountsRes.data.accounts.length,
    transactions: imported,
  };
}

/**
 * Pulls everything that changed for one Item via /transactions/sync.
 *
 * Plaid paginates with a cursor. The whole update set is collected before
 * anything is written, per Plaid's guidance: applying page 1 and then failing
 * on page 2 would advance nothing but leave a partially-updated ledger, and the
 * cursor is only durable once the data it describes has landed.
 */
export async function syncTransactions(userId: number, itemId: number): Promise<number> {
  const item = await queryOne<{ access_token: string; cursor: string | null }>(
    "SELECT access_token, cursor FROM items WHERE id = $1 AND user_id = $2",
    [itemId, userId],
  );
  if (!item?.access_token) return 0;

  const client = plaid();
  const accessToken = decrypt(item.access_token);

  const added: PlaidTransaction[] = [];
  const modified: PlaidTransaction[] = [];
  const removed: string[] = [];

  let cursor = item.cursor ?? undefined;
  let hasMore = true;
  let pages = 0;

  while (hasMore) {
    const res = await client.transactionsSync({
      access_token: accessToken,
      cursor,
      count: 500,
    });
    added.push(...res.data.added);
    modified.push(...res.data.modified);
    removed.push(...res.data.removed.map((r) => r.transaction_id));
    cursor = res.data.next_cursor;
    hasMore = res.data.has_more;

    // A malformed cursor could otherwise loop forever against a paid API.
    if (++pages > 60) break;
  }

  // Map Plaid account ids to our rows once, rather than per transaction.
  const accountRows = await query<{ id: number; plaid_account_id: string }>(
    "SELECT id, plaid_account_id FROM accounts WHERE item_id = $1 AND plaid_account_id IS NOT NULL",
    [itemId],
  );
  const accountByPlaidId = new Map(accountRows.map((a) => [a.plaid_account_id, a.id]));

  await transaction(async (c) => {
    for (const t of [...added, ...modified]) {
      const accountId = accountByPlaidId.get(t.account_id);
      if (!accountId) continue; // an account we do not track (investment, loan)

      await c.query(
        `INSERT INTO transactions
           (user_id, account_id, date, name, merchant_name, amount, category, pending,
            plaid_transaction_id)
         VALUES ($1,$2,$3::date,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (plaid_transaction_id) DO UPDATE
           SET date = EXCLUDED.date, name = EXCLUDED.name,
               merchant_name = EXCLUDED.merchant_name, amount = EXCLUDED.amount,
               category = EXCLUDED.category, pending = EXCLUDED.pending`,
        [
          userId,
          accountId,
          t.date,
          t.name,
          t.merchant_name ?? t.name,
          // Plaid's sign convention already matches ours: positive is money out.
          t.amount,
          mapCategory(t),
          t.pending,
          t.transaction_id,
        ],
      );
    }

    if (removed.length) {
      await c.query(
        "DELETE FROM transactions WHERE user_id = $1 AND plaid_transaction_id = ANY($2::text[])",
        [userId, removed],
      );
    }

    // The cursor is committed in the same transaction as the rows it covers, so
    // a crash re-fetches that page rather than skipping it.
    await c.query(
      "UPDATE items SET cursor = $1, last_synced_at = now() WHERE id = $2",
      [cursor ?? null, itemId],
    );
  });

  await refreshBalances(userId, itemId, accessToken);
  return added.length + modified.length;
}

/** Refreshes stored balances; they drift as soon as anything settles. */
async function refreshBalances(userId: number, itemId: number, accessToken: string) {
  try {
    const res = await plaid().accountsBalanceGet({ access_token: accessToken });
    for (const a of res.data.accounts) {
      const m = mapAccount(a);
      await query(
        `UPDATE accounts
            SET current_balance = $1, available_balance = $2, credit_limit = $3
          WHERE plaid_account_id = $4 AND user_id = $5`,
        [m.current_balance, m.available_balance, m.credit_limit, m.plaid_account_id, userId],
      );
    }
  } catch (e) {
    // Stale balances are a much smaller problem than a failed sync.
    console.error("[plaid] balance refresh failed", e);
  }
}

/** Re-syncs every linked Item, then re-derives insights once. */
export async function syncAllItems(userId: number) {
  const items = await query<{ id: number }>(
    "SELECT id FROM items WHERE user_id = $1 AND plaid_item_id IS NOT NULL",
    [userId],
  );

  let total = 0;
  for (const item of items) {
    try {
      total += await syncTransactions(userId, item.id);
    } catch (e) {
      // One revoked or errored Item must not stop the others from syncing.
      console.error(`[plaid] sync failed for item ${item.id}`, e);
    }
  }

  await syncInsights(userId);
  return { items: items.length, transactions: total };
}

/** Removes the Item at Plaid as well as locally, so the token stops working. */
export async function removeItem(userId: number, itemId: number) {
  const item = await queryOne<{ access_token: string | null }>(
    "SELECT access_token FROM items WHERE id = $1 AND user_id = $2",
    [itemId, userId],
  );
  if (!item) return false;

  if (item.access_token) {
    try {
      await plaid().itemRemove({ access_token: decrypt(item.access_token) });
    } catch (e) {
      // Revoking at Plaid can fail if the Item is already gone; unlink anyway
      // rather than stranding the row in the user's account list.
      console.error("[plaid] itemRemove failed", e);
    }
  }

  await query("DELETE FROM items WHERE id = $1 AND user_id = $2", [itemId, userId]);
  await syncInsights(userId);
  return true;
}

function countryCodes() {
  const raw = process.env.PLAID_COUNTRY_CODES ?? "US";
  return raw.split(",").map((c) => c.trim().toUpperCase()) as never;
}

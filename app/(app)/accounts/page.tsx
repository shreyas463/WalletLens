import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { AccountsView, type Account } from "@/components/accounts-view";

export const metadata = { title: "Accounts — WalletLens" };
export const dynamic = "force-dynamic";

export default async function AccountsPage() {
  const user = await requireUser();

  const accounts = await query<Account>(
    `SELECT a.id, a.name, a.type, a.subtype, a.mask,
            a.current_balance::float8   AS current_balance,
            a.available_balance::float8 AS available_balance,
            a.credit_limit::float8      AS credit_limit,
            i.id AS item_id, i.institution_name, i.logo_color,
            (SELECT COUNT(*)::int FROM transactions t WHERE t.account_id = a.id) AS transaction_count
       FROM accounts a
       JOIN items i ON i.id = a.item_id
      WHERE a.user_id = $1
      ORDER BY i.created_at,
               CASE a.subtype WHEN 'checking' THEN 0 WHEN 'savings' THEN 1 ELSE 2 END`,
    [user.id],
  );

  return (
    <Suspense>
      <AccountsView accounts={accounts} />
    </Suspense>
  );
}

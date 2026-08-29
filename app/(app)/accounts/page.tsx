import { requireUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { AccountsView, type Account } from "@/components/accounts-view";
import { plaidConfigured } from "@/lib/plaid";

export const metadata = { title: "Accounts — WalletLens" };
export const dynamic = "force-dynamic";

export default async function AccountsPage({
  searchParams,
}: {
  searchParams: Promise<{ connect?: string }>;
}) {
  const user = await requireUser();
  // Signup sends people here as /accounts?connect=1 so linking a bank is the
  // next thing that happens rather than something they have to go find.
  const { connect } = await searchParams;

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
    <AccountsView
      accounts={accounts}
      autoConnect={connect === "1"}
      configured={plaidConfigured()}
    />
  );
}

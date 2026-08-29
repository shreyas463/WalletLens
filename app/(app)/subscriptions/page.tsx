import { requireUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { todayIso } from "@/lib/format";
import { SubscriptionsView, type Subscription } from "@/components/subscriptions-view";
import { ConnectPrompt } from "@/components/connect-prompt";
import { plaidConfigured } from "@/lib/plaid";

export const metadata = { title: "Subscriptions — WalletLens" };
export const dynamic = "force-dynamic";

export default async function SubscriptionsPage() {
  const user = await requireUser();

  const [subscriptions, accounts] = await Promise.all([
    query<Subscription>(
      `SELECT s.id, s.merchant_name, s.amount::float8 AS amount, s.frequency, s.category,
              s.kind, s.occurrences, s.confidence::float8 AS confidence, s.source, s.status,
              to_char(s.last_date,'YYYY-MM-DD') AS last_date,
              to_char(s.next_date,'YYYY-MM-DD') AS next_date,
              a.name AS account_name, a.mask, i.institution_name, i.logo_color,
              (s.amount * CASE s.frequency
                 WHEN 'weekly' THEN 52 WHEN 'biweekly' THEN 26 WHEN 'monthly' THEN 12
                 WHEN 'quarterly' THEN 4 ELSE 1 END)::float8 AS annual_cost
         FROM subscriptions s
         -- See the note in app/api/subscriptions/route.ts: scoping the join to
         -- the owning user keeps a mispointed account_id from leaking details.
         LEFT JOIN accounts a ON a.id = s.account_id AND a.user_id = s.user_id
         LEFT JOIN items i ON i.id = a.item_id
        WHERE s.user_id = $1
        ORDER BY annual_cost DESC`,
      [user.id],
    ),
    query<{ id: number; name: string; mask: string; institution_name: string }>(
      `SELECT a.id, a.name, a.mask, i.institution_name
         FROM accounts a JOIN items i ON i.id = a.item_id
        WHERE a.user_id = $1 ORDER BY i.created_at, a.id`,
      [user.id],
    ),
  ]);

  if (accounts.length === 0 && subscriptions.length === 0)
    return <ConnectPrompt configured={plaidConfigured()} />;

  return (
    <SubscriptionsView subscriptions={subscriptions} accounts={accounts} today={todayIso()} />
  );
}

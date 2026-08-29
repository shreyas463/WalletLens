import { requireUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { TransactionsView } from "@/components/transactions-view";
import { ConnectPrompt } from "@/components/connect-prompt";
import { plaidConfigured } from "@/lib/plaid";

export const metadata = { title: "Transactions — WalletLens" };
export const dynamic = "force-dynamic";

const BASE_CATEGORIES = [
  "Groceries", "Dining", "Shopping", "Transportation", "Entertainment",
  "Subscriptions", "Health & Fitness", "Software", "Utilities", "Phone",
  "Insurance", "Rent", "Travel", "Education", "Personal Care",
  "Income", "Transfer", "Credit Card Payment", "Other",
];

export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string }>;
}) {
  const user = await requireUser();
  const { category } = await searchParams;

  const [accounts, used] = await Promise.all([
    query<{ id: number; name: string; mask: string; institution_name: string }>(
      `SELECT a.id, a.name, a.mask, i.institution_name
         FROM accounts a JOIN items i ON i.id = a.item_id
        WHERE a.user_id = $1 ORDER BY i.created_at, a.id`,
      [user.id],
    ),
    query<{ category: string }>(
      `SELECT DISTINCT COALESCE(user_category, category) AS category
         FROM transactions WHERE user_id = $1`,
      [user.id],
    ),
  ]);

  if (accounts.length === 0) return <ConnectPrompt configured={plaidConfigured()} />;

  const categories = [...new Set([...BASE_CATEGORIES, ...used.map((u) => u.category)])].sort();

  return (
    <TransactionsView
      categories={categories}
      accounts={accounts}
      initialCategory={category}
    />
  );
}

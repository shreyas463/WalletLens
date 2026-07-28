import { query } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { ok, route } from "@/lib/api";

const BASE = [
  "Groceries", "Dining", "Shopping", "Transportation", "Entertainment",
  "Subscriptions", "Health & Fitness", "Software", "Utilities", "Phone",
  "Insurance", "Rent", "Travel", "Education", "Personal Care",
  "Income", "Transfer", "Credit Card Payment", "Other",
];

export const GET = route(async () => {
  const user = await requireUser();
  const used = await query<{ category: string }>(
    `SELECT DISTINCT COALESCE(user_category, category) AS category
       FROM transactions WHERE user_id = $1`,
    [user.id],
  );
  const all = [...new Set([...BASE, ...used.map((u) => u.category)])].sort();
  return ok({ categories: all });
});

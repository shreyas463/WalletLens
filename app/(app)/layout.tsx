import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { Shell } from "@/components/shell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const [{ unread }] = await query<{ unread: number }>(
    "SELECT COUNT(*)::int AS unread FROM notifications WHERE user_id = $1 AND NOT read",
    [user.id],
  );

  return (
    <Shell user={{ name: user.name, email: user.email }} unread={unread}>
      {children}
    </Shell>
  );
}

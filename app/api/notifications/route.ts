import { query } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { ok, route } from "@/lib/api";

export const GET = route(async () => {
  const user = await requireUser();
  const notifications = await query(
    `SELECT id, type, title, body, read, to_char(created_at,'YYYY-MM-DD') AS created_at
       FROM notifications WHERE user_id = $1
      ORDER BY read ASC, created_at DESC, id DESC LIMIT 50`,
    [user.id],
  );
  const [{ unread }] = await query<{ unread: number }>(
    "SELECT COUNT(*)::int AS unread FROM notifications WHERE user_id = $1 AND NOT read",
    [user.id],
  );
  return ok({ notifications, unread });
});

/** Marks one notification read, or all of them when no id is given. */
export const PATCH = route(async (req: Request) => {
  const user = await requireUser();
  const { id } = await req.json().catch(() => ({ id: undefined }));

  if (id === undefined) {
    await query("UPDATE notifications SET read = true WHERE user_id = $1", [user.id]);
  } else {
    await query("UPDATE notifications SET read = true WHERE id = $1 AND user_id = $2", [
      Number(id), user.id,
    ]);
  }
  return ok({ ok: true });
});

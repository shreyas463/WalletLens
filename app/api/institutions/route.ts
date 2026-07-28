import { query } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { INSTITUTIONS } from "@/lib/mockbank";
import { ok, route } from "@/lib/api";

export const GET = route(async () => {
  const user = await requireUser();
  const linked = await query<{ institution_id: string }>(
    "SELECT institution_id FROM items WHERE user_id = $1",
    [user.id],
  );
  const linkedIds = new Set(linked.map((l) => l.institution_id));
  return ok({
    institutions: INSTITUTIONS.map((i) => ({ ...i, linked: linkedIds.has(i.id) })),
  });
});

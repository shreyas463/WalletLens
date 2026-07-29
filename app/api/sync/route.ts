import { requireUser } from "@/lib/auth";
import { syncAllItems } from "@/lib/connect";
import { ok, route } from "@/lib/api";

/**
 * Pulls fresh transactions from every linked bank, then re-derives insights.
 *
 * Each Item syncs from its stored cursor, so this fetches only what changed
 * rather than re-downloading history on every press.
 */
export const POST = route(async () => {
  const user = await requireUser();
  return ok(await syncAllItems(user.id));
});

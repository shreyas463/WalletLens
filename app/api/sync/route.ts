import { requireUser } from "@/lib/auth";
import { syncInsights } from "@/lib/sync";
import { ok, route } from "@/lib/api";

export const POST = route(async () => {
  const user = await requireUser();
  const result = await syncInsights(user.id);
  return ok(result);
});

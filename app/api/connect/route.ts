import { requireUser } from "@/lib/auth";
import { connectInstitution } from "@/lib/connect";
import { ok, fail, route } from "@/lib/api";

export const POST = route(async (req: Request) => {
  const user = await requireUser();
  const { institutionId } = await req.json();
  if (typeof institutionId !== "string") return fail("institutionId is required");

  const result = await connectInstitution(user.id, institutionId);
  if (result.alreadyLinked) return fail(`${result.institution} is already connected`, 409);
  return ok(result, 201);
});

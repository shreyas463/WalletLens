import { requireUser } from "@/lib/auth";
import { ok, fail, route } from "@/lib/api";
import { exchangePublicToken } from "@/lib/connect";

/**
 * Completes the link: swaps the public token Plaid Link returned for a
 * long-lived access token, imports accounts and history, and derives insights.
 */
export const POST = route(async (req: Request) => {
  const user = await requireUser();
  const { public_token } = await req.json();

  if (typeof public_token !== "string" || !public_token.trim()) {
    return fail("A public token is required");
  }

  const result = await exchangePublicToken(user.id, public_token);

  if (result.alreadyLinked) {
    return fail(
      result.institution
        ? `${result.institution} is already connected`
        : "That account is already connected",
      409,
    );
  }

  return ok(result, 201);
});

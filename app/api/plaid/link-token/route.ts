import { requireUser } from "@/lib/auth";
import { ok, fail, route } from "@/lib/api";
import { plaid, plaidConfigured } from "@/lib/plaid";
import { Products, CountryCode } from "plaid";

/**
 * Mints the short-lived token that opens Plaid Link in the browser.
 *
 * Scoped to the signed-in user: client_user_id is the account this Item will be
 * attached to, so a link token minted for one user cannot import a bank into
 * another's account.
 */
export const POST = route(async () => {
  const user = await requireUser();

  // Missing keys are a deployment state, not an internal failure, so say so
  // plainly instead of returning the generic 500 the route wrapper would give.
  // Nothing here is sensitive — it names which variables are absent, not their
  // values.
  if (!plaidConfigured()) {
    return fail(
      "Bank connections are not configured on this deployment. " +
        "Set PLAID_CLIENT_ID and PLAID_SECRET to enable them.",
      503,
    );
  }

  const codes = (process.env.PLAID_COUNTRY_CODES ?? "US")
    .split(",")
    .map((c) => c.trim().toUpperCase() as CountryCode);

  const res = await plaid().linkTokenCreate({
    user: { client_user_id: String(user.id) },
    client_name: "WalletLens",
    products: [Products.Transactions],
    country_codes: codes,
    language: "en",
    ...(process.env.PLAID_REDIRECT_URI
      ? { redirect_uri: process.env.PLAID_REDIRECT_URI }
      : {}),
  });

  return ok({ link_token: res.data.link_token, expiration: res.data.expiration });
});

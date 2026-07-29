import { Configuration, PlaidApi, PlaidEnvironments } from "plaid";
import type { Transaction as PlaidTransaction, AccountBase } from "plaid";

/**
 * Plaid client and the mapping from Plaid's data shape onto ours.
 *
 * Environments:
 *   sandbox     — Plaid's test banks, credentials user_good / pass_good.
 *   production  — real financial institutions. Billed per API call.
 *
 * There is no free production tier; Plaid grants a limited number of live
 * production calls for testing before you enable billing.
 */

const PLAID_ENV = (process.env.PLAID_ENV ?? "sandbox").toLowerCase();

function credentials() {
  const clientId = process.env.PLAID_CLIENT_ID;
  const secret = process.env.PLAID_SECRET;

  if (!clientId || !secret) {
    throw new Error(
      "PLAID_CLIENT_ID and PLAID_SECRET are not set. Create a Plaid account at " +
        "dashboard.plaid.com, then copy the client_id and the secret for the " +
        `'${PLAID_ENV}' environment into your environment variables.`,
    );
  }
  return { clientId, secret };
}

let cached: PlaidApi | null = null;

export function plaid(): PlaidApi {
  if (cached) return cached;

  const { clientId, secret } = credentials();
  const basePath = PlaidEnvironments[PLAID_ENV];
  if (!basePath) {
    throw new Error(`PLAID_ENV must be 'sandbox' or 'production', got '${PLAID_ENV}'.`);
  }

  cached = new PlaidApi(
    new Configuration({
      basePath,
      baseOptions: {
        headers: { "PLAID-CLIENT-ID": clientId, "PLAID-SECRET": secret },
      },
    }),
  );
  return cached;
}

export function plaidEnv() {
  return PLAID_ENV;
}

/** True when Plaid is configured, so the UI can explain itself instead of erroring. */
export function plaidConfigured() {
  return Boolean(process.env.PLAID_CLIENT_ID && process.env.PLAID_SECRET);
}

/**
 * Plaid's personal finance categories mapped onto the vocabulary this app
 * already uses for detection and colouring.
 *
 * Detection depends on these names: `Transfer` and `Credit Card Payment` are
 * excluded from BOTH the subscription and income passes as internal movement,
 * and `Income` drives payday detection. Getting those three wrong would either
 * invent subscriptions out of card payments or miss someone's salary.
 */
const PFC_MAP: Record<string, string> = {
  INCOME: "Income",
  TRANSFER_IN: "Transfer",
  TRANSFER_OUT: "Transfer",
  LOAN_PAYMENTS: "Credit Card Payment",
  BANK_FEES: "Other",
  ENTERTAINMENT: "Entertainment",
  FOOD_AND_DRINK: "Dining",
  GENERAL_MERCHANDISE: "Shopping",
  HOME_IMPROVEMENT: "Other",
  MEDICAL: "Health & Fitness",
  PERSONAL_CARE: "Personal Care",
  GENERAL_SERVICES: "Other",
  GOVERNMENT_AND_NON_PROFIT: "Other",
  TRANSPORTATION: "Transportation",
  TRAVEL: "Travel",
  RENT_AND_UTILITIES: "Utilities",
};

/** Detailed categories worth splitting out of their coarse parent. */
const DETAILED_MAP: Record<string, string> = {
  FOOD_AND_DRINK_GROCERIES: "Groceries",
  RENT_AND_UTILITIES_RENT: "Rent",
  RENT_AND_UTILITIES_TELEPHONE: "Phone",
  RENT_AND_UTILITIES_INTERNET: "Phone",
  GENERAL_SERVICES_INSURANCE: "Insurance",
  GENERAL_SERVICES_EDUCATION: "Education",
  ENTERTAINMENT_TV_AND_MOVIES: "Subscriptions",
  ENTERTAINMENT_MUSIC_AND_AUDIO: "Subscriptions",
  GENERAL_MERCHANDISE_ELECTRONICS: "Shopping",
  GENERAL_MERCHANDISE_ONLINE_MARKETPLACES: "Shopping",
  PERSONAL_CARE_GYMS_AND_FITNESS_CENTERS: "Health & Fitness",
  LOAN_PAYMENTS_CREDIT_CARD_PAYMENT: "Credit Card Payment",
  LOAN_PAYMENTS_MORTGAGE_PAYMENT: "Rent",
  TRANSFER_OUT_ACCOUNT_TRANSFER: "Transfer",
  TRANSFER_IN_ACCOUNT_TRANSFER: "Transfer",
  TRANSFER_IN_DEPOSIT: "Income",
  INCOME_WAGES: "Income",
};

export function mapCategory(tx: PlaidTransaction): string {
  const pfc = tx.personal_finance_category;
  if (pfc?.detailed && DETAILED_MAP[pfc.detailed]) return DETAILED_MAP[pfc.detailed];
  if (pfc?.primary && PFC_MAP[pfc.primary]) return PFC_MAP[pfc.primary];

  // Legacy `category` array, for Items that predate personal finance categories.
  const legacy = tx.category?.[0];
  if (legacy) {
    const direct: Record<string, string> = {
      Transfer: "Transfer",
      Payment: "Credit Card Payment",
      Travel: "Travel",
      Shops: "Shopping",
      "Food and Drink": "Dining",
      Recreation: "Entertainment",
      Service: "Other",
      Healthcare: "Health & Fitness",
    };
    if (direct[legacy]) return direct[legacy];
  }
  return "Other";
}

/**
 * Plaid's account type/subtype, narrowed to what the schema stores.
 * Anything that is not a card is treated as depository — investment and loan
 * accounts are out of scope, and mislabelling one as credit would flip the sign
 * of its balance in the net-worth figure.
 */
export function mapAccount(a: AccountBase) {
  const type = a.type === "credit" ? "credit" : "depository";
  return {
    plaid_account_id: a.account_id,
    name: a.name || a.official_name || "Account",
    type,
    subtype: a.subtype ?? (type === "credit" ? "credit card" : "checking"),
    mask: a.mask ?? "0000",
    current_balance: a.balances.current ?? 0,
    available_balance: a.balances.available ?? null,
    credit_limit: a.balances.limit ?? null,
  };
}

/** A colour for the institution avatar, stable for a given institution id. */
export function institutionColor(institutionId: string): string {
  const palette = [
    "#2a78d6", "#eb6834", "#1baf7a", "#e34948",
    "#4a3aa7", "#eda100", "#e87ba4", "#008300",
  ];
  let h = 0;
  for (let i = 0; i < institutionId.length; i++) {
    h = (h * 31 + institutionId.charCodeAt(i)) >>> 0;
  }
  return palette[h % palette.length];
}

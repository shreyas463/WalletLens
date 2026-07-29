# WalletLens

A personal finance web app that finds the recurring charges you forgot about, tells you what's leaving your account next, and learns when you get paid — a free alternative to Rocket Money, without the bill negotiation and upsells.

## What it does

**Subscription detection.** The core feature. WalletLens groups your transactions by merchant and looks at the *rhythm* of the charges — the gaps between them and how stable the amounts are — rather than matching against a list of known subscription companies. That means it catches your local gym and your landlord as readily as it catches Netflix. Detected charges are split into **subscriptions** (things you could cancel) and **bills** (rent, utilities, insurance), because "you're spending $2,449/month on subscriptions" is not a useful sentence when $1,800 of it is rent.

**Upcoming payments.** A 30-day forward calendar of every scheduled charge and deposit, projected through the whole window — a biweekly paycheck shows up twice, a weekly charge four times — plus a running "cash after 30 days" figure.

**Payday detection.** The same recurrence engine, run over deposits instead of charges, to find your pay cadence and predict the next one.

**Spending insight.** Month-over-month spending vs. income, a category breakdown for the current month, and a searchable, filterable transaction list where you can correct any category (optionally applying the fix to every transaction from that merchant).

**Notifications.** Alerts for newly detected subscriptions, charges landing in the next five days, upcoming paydays, and unusual transactions — a charge more than 3× your typical spend at that merchant, judged against at least five prior visits.

## Try it

```bash
npm install
createdb walletlens
npm run dev
```

Open http://localhost:3000, create an account, and connect one of the sandbox institutions — you get nine months of generated history to explore.

To skip signup, seed the shared demo account directly:

```bash
curl -X POST localhost:3000/api/demo
```

That creates a sample account with two linked banks and nine months of history. It resets its own data on each call.

Requires Node 20+ and a local PostgreSQL server. The app creates its own schema on first run; no migration step. Set `DATABASE_URL` to point somewhere other than `postgresql://$USER@localhost:5432/walletlens`.

For anything but local development, set `AUTH_SECRET` to a long random string — it signs session tokens, and the built-in fallback is a known constant. See `.env.example` for every variable.

## Deploying

WalletLens needs a Node server and a Postgres database: sixteen API routes, server-rendered pages that query the database directly, and session cookies set server-side. **Static hosts such as GitHub Pages cannot run it** — they serve files, not code, so a static export would produce a shell with every feature dead.

Vercel hosts it natively on the free tier.

1. **Create a database.** [Neon](https://neon.tech) and [Supabase](https://supabase.com) both have free tiers. Copy the **pooled** connection string — Neon's `-pooler` host, or Supabase's port 6543. Serverless runs many short-lived instances, and a direct connection per instance exhausts the connection limit.
2. **Import the repo** at [vercel.com/new](https://vercel.com/new). Next.js is detected automatically; no build configuration needed.
3. **Set environment variables** in the Vercel project settings:

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | the pooled connection string from step 1 |
   | `AUTH_SECRET` | `openssl rand -base64 32` |
   | `NEXT_PUBLIC_GOATCOUNTER_CODE` | optional, see below |

4. **Deploy.** The schema is created on the first request — there is no migration step.

`AUTH_SECRET` is not optional in production: the app refuses to start without it, because the development fallback is a constant published in this repository and anyone could use it to mint a session for any account.

### Analytics

Page views are tracked with [GoatCounter](https://www.goatcounter.com), which sets no cookies and stores no personal data — so the app needs no consent banner, which matters for a page that is otherwise about someone's bank balances.

Register a site, then set `NEXT_PUBLIC_GOATCOUNTER_CODE` to the subdomain part only (for `walletlens.goatcounter.com`, use `walletlens`). Leave it unset and no script is loaded at all.

Client-side navigation is counted explicitly in `components/analytics.tsx`: the script's own onload counter fires once per document, and an App Router route change never reloads the document, so every page after the first would otherwise go uncounted.

## Architecture

```
app/
  (app)/            authenticated pages — dashboard, transactions, subscriptions, upcoming, accounts
  api/              REST routes: auth, connect, transactions, subscriptions, insights, notifications
  page.tsx          landing page
components/         UI primitives, charts, and the page-level client views
lib/
  recurrence.ts     the detection engine — merchant normalization, gap analysis, scoring
  sync.ts           re-derives subscriptions, paydays, and alerts from raw transactions
  insights.ts       aggregate queries: summary, monthly totals, category breakdown, forward calendar
  mockbank.ts       sandbox data provider (stands in for Plaid)
  connect.ts        links an institution: creates accounts + transactions, then syncs
  db.ts             pool, schema, query helpers
  auth.ts           bcrypt + JWT session cookies
```

**Stack:** Next.js 16 (App Router), TypeScript, PostgreSQL via `pg`, Tailwind v4. Pages are server components that call `lib/` directly; mutations go through API routes and `router.refresh()`. No ORM and no charting library — the queries and the charts are both small enough that the dependencies cost more than they save.

### How detection works

`lib/recurrence.ts` is the heart of it:

1. **Normalize** merchant names — strip processor prefixes (`SQ *`, `TST*`), store numbers, embedded dates — so `SQ *JOES PIZZA #4821` and `JOES PIZZA` group together.
2. **Group** by normalized name, collapsing same-day duplicates so a double swipe doesn't read as two billing periods.
3. **Measure** the gaps between consecutive charges and take the median. If it falls inside a frequency window (weekly, biweekly, monthly, quarterly, yearly), it's a candidate.
4. **Score** on three axes: how tightly the gaps cluster around the median, how stable the amounts are (utilities vary; a 30% typical swing is still recurring), and how many occurrences there are. Anything below 0.5 confidence is dropped.
5. **Check it's still alive** — a "monthly" charge last seen eight months ago is a dead subscription, not an upcoming one.

Projection is calendar-aware: a charge on the 31st lands on the last day of a short month rather than spilling into the next one, matching what banks actually do.

Detection is idempotent. Re-running it refreshes amounts and dates but never resurrects a subscription you ignored, and never converts a manually added one back to "detected."

### On the bank connection

The spec this project started from called for Plaid. Plaid's sandbox still requires API keys and a network round-trip, so this build ships a local sandbox provider (`lib/mockbank.ts`) that generates the same *shape* of data Plaid returns — institution → accounts → transactions, using Plaid's sign convention where positive means money out.

The seam is `lib/connect.ts`. Swapping in the real thing means replacing the `generateTransactions` call with `/item/public_token/exchange` + `/transactions/sync`; nothing downstream — detection, insights, or UI — knows the difference.

## Deliberately out of scope

Bill negotiation, credit scoring, and investment tracking, all for the same reason: they need real financial partnerships or licensing, and none of them makes the core "where is my money going" question any clearer.

## Notes for contributors

- `npm run build` typechecks the whole project; there's no separate lint step.
- Transaction amounts follow Plaid's convention: **positive is money out**. This trips everyone up once.
- The chart colors come from a categorical palette validated for colorblind separation and contrast against both the light and dark surfaces. If you add a series, don't pick a hue by eye — the light and dark steps in `app/globals.css` are chosen as a set.

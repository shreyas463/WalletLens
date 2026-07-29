# WalletLens

Finds the recurring charges you forgot about, tells you what's leaving your account next, and learns when you get paid. A free alternative to Rocket Money, without the bill negotiation and upsells.

**Live:** [wallet-lens-woad.vercel.app](https://wallet-lens-woad.vercel.app)

## What it does

- **Subscription detection** — groups transactions by merchant and reads the *rhythm* of the charges rather than matching a list of known companies, so it catches your gym and your landlord as readily as Netflix. Detected charges split into subscriptions (cancellable) and bills (rent, utilities), because "$2,449/month on subscriptions" isn't useful when $1,800 of it is rent.
- **Upcoming payments** — a 30-day forward calendar, projected through the whole window, plus a running "cash after 30 days".
- **Payday detection** — the same engine run over deposits, to predict your next paycheck.
- **Spending insight** — month-over-month totals, category breakdown, and a searchable transaction list where any category can be corrected in one click.
- **Notifications** — new subscriptions, charges landing in the next five days, upcoming paydays, and unusually large charges.

## Architecture

```mermaid
flowchart TB
    subgraph browser["Browser"]
        views["Client views<br/>charts · filters · forms"]
    end

    subgraph server["Next.js server"]
        pages["Server components<br/>authenticated pages"]
        api["Route handlers<br/>app/api"]
    end

    subgraph core["lib/ — the actual logic"]
        auth["auth.ts<br/>bcrypt · JWT cookies"]
        recurrence["recurrence.ts<br/>detection engine"]
        sync["sync.ts<br/>re-derives insights"]
        insights["insights.ts<br/>aggregates · forecast"]
        connect["connect.ts<br/>links an institution"]
    end

    bank["mockbank.ts<br/>sandbox provider<br/>swap for Plaid here"]
    db[("PostgreSQL")]

    views -->|"fetch"| api
    pages --> insights
    pages --> auth
    api --> auth
    api --> insights
    api --> connect
    connect --> bank
    connect --> sync
    sync --> recurrence
    insights --> db
    sync --> db
    auth --> db
    connect --> db
```

Pages are server components that call `lib/` directly; mutations go through API routes and `router.refresh()`. No ORM and no charting library — the queries and charts are small enough that the dependencies cost more than they save.

**Stack:** Next.js 16 (App Router), TypeScript, PostgreSQL via `pg`, Tailwind v4.

## Running locally

```bash
npm install
createdb walletlens
npm run dev
```

Open http://localhost:3000, create an account, and connect a sandbox institution for nine months of generated history. To skip signup:

```bash
curl -X POST localhost:3000/api/demo
```

Needs Node 20+ and PostgreSQL. The schema is created on first run — no migration step.

```bash
npm test        # 180 tests
npm run build   # also typechecks
```

## Deploying

Needs a Node server and a Postgres database. **Static hosts like GitHub Pages cannot run it** — sixteen API routes, server components that query the database, and server-set session cookies.

1. Create a database ([Neon](https://neon.tech) free tier). Copy the **pooled** connection string — Neon's `-pooler` host. Serverless runs many short-lived instances, and a direct connection per instance exhausts the connection limit.
2. Import the repo at [vercel.com/new](https://vercel.com/new).
3. Set environment variables (see `.env.example`):

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | the pooled connection string |
   | `AUTH_SECRET` | `openssl rand -base64 32` |

4. Redeploy — variables never apply to existing deployments.

`AUTH_SECRET` is not optional in production. The app refuses to start without it, because the development fallback is a constant published in this repository and anyone could use it to forge a session for any account.

## How detection works

`lib/recurrence.ts` is the heart of it:

1. **Normalize** merchant names — strip processor prefixes (`SQ *`, `TST*`), store numbers, embedded dates — so `SQ *JOES PIZZA #4821` and `JOES PIZZA` group together.
2. **Group** by normalized name, collapsing same-day duplicates so a double swipe isn't two billing periods.
3. **Measure** gaps between charges and take the median. Inside a frequency window (weekly through yearly), it's a candidate.
4. **Score** on gap tightness, amount stability (utilities vary — a 30% swing is still recurring), and occurrence count. Below 0.5 confidence is dropped.
5. **Check it's still alive** — a "monthly" charge last seen eight months ago is dead, not upcoming.

Projection is calendar-aware: a charge on the 31st lands on the last day of a short month rather than spilling over, matching what banks do.

Detection is idempotent. Re-running refreshes amounts and dates but never resurrects a subscription you ignored, never converts a manual entry back to "detected", and marks charges that stopped as cancelled instead of billing them forever.

## On the bank connection

The spec called for Plaid, whose sandbox still needs API keys and a network round-trip, so this ships a local provider (`lib/mockbank.ts`) generating the same *shape* Plaid returns — institution → accounts → transactions, using Plaid's convention where **positive means money out**.

The seam is `lib/connect.ts`: swapping in the real thing means replacing `generateTransactions` with `/item/public_token/exchange` + `/transactions/sync`. Nothing downstream knows the difference.

## Out of scope

Bill negotiation, credit scoring, and investment tracking — all need real financial partnerships or licensing, and none makes "where is my money going" any clearer.

## Notes

- Transaction amounts follow Plaid: **positive is money out**. This trips everyone up once.
- Chart colors come from a palette validated for colorblind separation and contrast against both surfaces. If you add a series, don't pick a hue by eye — the light and dark steps in `app/globals.css` are chosen as a set.
- `components/analytics.tsx` supports [GoatCounter](https://www.goatcounter.com) page views. It renders nothing unless `NEXT_PUBLIC_GOATCOUNTER_CODE` is set, so it's inert by default.

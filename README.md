*WIP*


# WalletLens

**The goal:** rebuild what Rocket Money does — subscription detection, upcoming payments, spending insight — as a completely free, open-source app. No subscription fee, no upsells, no cut of your savings.

**Live:** [wallet-lens-woad.vercel.app](https://wallet-lens-woad.vercel.app)

## What it does

- **Subscription detection** — groups transactions by merchant and reads the *rhythm* of the charges rather than matching a list of known companies, so it catches your gym and your landlord as readily as Netflix. Splits them into subscriptions you could cancel and bills you can't.
- **Upcoming payments** — a 30-day forward calendar of every charge and deposit, plus a running "cash after 30 days".
- **Payday detection** — the same engine run over deposits, to predict your next paycheck.
- **Spending insight** — month-over-month totals, category breakdown, and a searchable transaction list where any category can be corrected in one click.
- **Notifications** — new subscriptions, charges landing in the next five days, upcoming paydays, unusually large charges.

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
        connect["connect.ts<br/>Plaid link · sync"]
        crypto["crypto.ts<br/>encrypts access tokens"]
    end

    bank["Plaid<br/>Link · transactions/sync"]
    db[("PostgreSQL")]

    views -->|"fetch"| api
    pages --> insights
    pages --> auth
    api --> auth
    api --> insights
    api --> connect
    connect --> bank
    connect --> crypto
    connect --> sync
    sync --> recurrence
    insights --> db
    sync --> db
    auth --> db
    connect --> db
```


**Stack:** Next.js 16 (App Router), TypeScript, PostgreSQL via `pg`, Tailwind v4.

## Running locally

```bash
npm install
createdb walletlens
cp .env.example .env.local   # add your Plaid keys
npm run dev
```

Open http://localhost:3000, create an account, and click **Connect a bank**. With `PLAID_ENV=sandbox` you can log in to any institution with `user_good` / `pass_good` and get realistic test data — no real credentials involved.

Needs Node 20+ and PostgreSQL. The schema is created on first run — no migration step.

```bash
npm test        # 188 tests
npm run build   # also typechecks
```

## Deploying

Needs a Node server and a Postgres database, so static hosts like GitHub Pages can't run it.

1. Create a database ([Neon](https://neon.tech) free tier) and copy the **pooled** connection string — Neon's `-pooler` host. Serverless runs many short-lived instances, and a direct connection per instance exhausts the connection limit.
2. Import the repo at [vercel.com/new](https://vercel.com/new).
3. Set the environment variables (all in `.env.example`):

   | Variable | |
   |---|---|
   | `DATABASE_URL` | the pooled connection string |
   | `AUTH_SECRET` | `openssl rand -base64 32` |
   | `ENCRYPTION_KEY` | `openssl rand -base64 32` |
   | `PLAID_CLIENT_ID` / `PLAID_SECRET` | from [dashboard.plaid.com](https://dashboard.plaid.com) |
   | `PLAID_ENV` | `sandbox` or `production` |

4. Redeploy — variables never apply to existing deployments.

`AUTH_SECRET` and `ENCRYPTION_KEY` are not optional in production and the app refuses to start without them. The auth fallback is a constant published in this repository, so anyone could use it to forge a session; the encryption key protects stored Plaid access tokens, which grant ongoing read access to real bank accounts.

## Connecting real banks

Bank data comes from [Plaid](https://plaid.com). The user authenticates inside Plaid Link, so their bank credentials never reach this server — it only ever receives an access token, which is encrypted at rest with AES-256-GCM before being stored.

- **`PLAID_ENV=sandbox`** — Plaid's test institutions, free and unlimited. Log in with `user_good` / `pass_good`.
- **`PLAID_ENV=production`** — real banks. Billed per API call; Plaid grants a limited number of live calls for testing before you enable billing. There is no free production tier.

Transactions are pulled with `/transactions/sync`, which is cursor-based: each sync fetches only what changed. The cursor is committed in the same database transaction as the rows it describes, so a crash re-fetches that page rather than silently skipping it. Unlinking a bank calls `/item/remove`, so the stored token stops working rather than remaining live.

Data refreshes when you link an account and whenever you press **Re-scan**. Plaid webhooks would make that automatic and are the natural next addition.

## How detection works

`lib/recurrence.ts` is the heart of it:

1. **Normalize** merchant names — strip processor prefixes (`SQ *`, `TST*`), store numbers, embedded dates — so `SQ *JOES PIZZA #4821` and `JOES PIZZA` group together.
2. **Group** by normalized name, collapsing same-day duplicates so a double swipe isn't two billing periods.
3. **Measure** gaps between charges and take the median. Inside a frequency window (weekly through yearly), it's a candidate.
4. **Score** on gap tightness, amount stability (utilities vary — a 30% swing is still recurring), and occurrence count. Below 0.5 confidence is dropped.
5. **Check it's still alive** — a "monthly" charge last seen eight months ago is dead, not upcoming.

Projection is calendar-aware: a charge on the 31st lands on the last day of a short month rather than spilling over, matching what banks do. Detection is idempotent — re-running refreshes amounts and dates but never resurrects a subscription you ignored, and marks charges that stopped as cancelled instead of billing them forever.

Amounts follow Plaid's convention, where **positive means money out**. This trips everyone up once.

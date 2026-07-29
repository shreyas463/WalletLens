import { Pool, types } from "pg";

// pg returns NUMERIC as string to preserve precision. Every numeric column here
// is money under ~1e9, well inside float64's exact-integer-cents range.
types.setTypeParser(types.builtins.NUMERIC, (v) => parseFloat(v));
types.setTypeParser(types.builtins.DATE, (v) => v);

const globalForDb = globalThis as unknown as {
  pool?: Pool;
  schemaReady?: Promise<void>;
  schemaHash?: string;
};

/**
 * The localhost fallback is a development convenience. In production there is
 * no localhost Postgres, so falling back to it turns a missing environment
 * variable into ECONNREFUSED on every request — a generic 500 with nothing in
 * it pointing at the cause.
 *
 * The misconfiguration is recorded here but NOT thrown until something actually
 * tries to reach the database. Throwing at module load would fail `next build`
 * while collecting page data, which is both confusing and wrong: a build does
 * not need a live database, and pages that never query one should still
 * prerender.
 */
const misconfiguration =
  !process.env.DATABASE_URL && process.env.NODE_ENV === "production"
    ? new Error(
        "DATABASE_URL is not set. The app cannot fall back to a local database in " +
          "production. Set it to your provider's POOLED connection string " +
          "(Neon: the '-pooler' host; Supabase: port 6543).",
      )
    : null;

const connectionString =
  process.env.DATABASE_URL ??
  `postgresql://${process.env.USER ?? "postgres"}@localhost:5432/walletlens`;

/**
 * TLS policy.
 *
 * When the connection string carries an `sslmode`, pg parses it and we leave it
 * alone — the provider's own copy-paste string is the authority.
 *
 * Otherwise a remote production database gets TLS with full certificate
 * verification. Verification is deliberately NOT disabled: this connection
 * carries balances and transaction history, and `rejectUnauthorized: false`
 * accepts any certificate, which is exactly what a machine-in-the-middle
 * presents. Neon, Supabase and Vercel Postgres all serve certificates from
 * public CAs, so strict verification just works. A provider using a self-signed
 * certificate needs its CA supplied via PGSSLROOTCERT rather than turning
 * verification off.
 */
const urlDeclaresSsl = /\bsslmode=/.test(connectionString);
const isRemote = !/@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(connectionString);
const needsSsl = !urlDeclaresSsl && isRemote && process.env.NODE_ENV === "production";

export const pool =
  globalForDb.pool ??
  new Pool({
    connectionString,
    // Serverless runs many short-lived instances, each with its own pool, so a
    // generous per-instance max multiplies into connection exhaustion. Keep it
    // small in production and point DATABASE_URL at a pooled endpoint (Neon's
    // `-pooler` host, Supabase's port 6543).
    max: process.env.NODE_ENV === "production" ? 3 : 10,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    ...(needsSsl ? { ssl: { rejectUnauthorized: true } } : {}),
  });

// A pool error on an idle client is emitted on the pool itself; with no
// listener, Node treats it as an unhandled 'error' event and kills the process.
pool.on("error", (err) => console.error("[db] idle client error", err));

if (process.env.NODE_ENV !== "production") globalForDb.pool = pool;

export async function query<T = any>(text: string, params?: unknown[]): Promise<T[]> {
  await ready();
  const res = await pool.query(text, params);
  return res.rows as T[];
}

export async function queryOne<T = any>(text: string, params?: unknown[]): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}

export async function transaction<T>(fn: (c: import("pg").PoolClient) => Promise<T>): Promise<T> {
  await ready();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const out = await fn(client);
    await client.query("COMMIT");
    return out;
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id            BIGSERIAL PRIMARY KEY,
  email         TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  name          TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS items (
  id               BIGSERIAL PRIMARY KEY,
  user_id          BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  institution_id   TEXT NOT NULL,
  institution_name TEXT NOT NULL,
  logo_color       TEXT NOT NULL DEFAULT '#2a78d6',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS items_user_idx ON items(user_id);

-- Plaid linkage. access_token is encrypted at rest (lib/crypto.ts) because it is
-- a long-lived bearer credential for someone's real bank. cursor is the
-- /transactions/sync position, so each sync fetches only what changed.
ALTER TABLE items ADD COLUMN IF NOT EXISTS plaid_item_id  TEXT;
ALTER TABLE items ADD COLUMN IF NOT EXISTS access_token   TEXT;
ALTER TABLE items ADD COLUMN IF NOT EXISTS cursor         TEXT;
ALTER TABLE items ADD COLUMN IF NOT EXISTS last_synced_at TIMESTAMPTZ;

-- One row per Plaid Item is the correct uniqueness rule. The old constraint was
-- on (user_id, institution_id), which wrongly blocked a second, legitimately
-- different login at the same bank — a joint account alongside a personal one.
DROP INDEX IF EXISTS items_user_inst_uniq;
CREATE UNIQUE INDEX IF NOT EXISTS items_plaid_item_uniq
  ON items(plaid_item_id) WHERE plaid_item_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS accounts (
  id                BIGSERIAL PRIMARY KEY,
  user_id           BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_id           BIGINT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  name              TEXT NOT NULL,
  type              TEXT NOT NULL,          -- depository | credit
  subtype           TEXT NOT NULL,          -- checking | savings | credit card
  mask              TEXT NOT NULL,
  current_balance   NUMERIC(14,2) NOT NULL DEFAULT 0,
  available_balance NUMERIC(14,2),
  credit_limit      NUMERIC(14,2),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS accounts_user_idx ON accounts(user_id);

-- amount convention follows Plaid: positive = money out of the account
-- (spending), negative = money in (income, refunds, transfers received).
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS plaid_account_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS accounts_plaid_uniq
  ON accounts(plaid_account_id) WHERE plaid_account_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS transactions (
  id            BIGSERIAL PRIMARY KEY,
  user_id       BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_id    BIGINT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  date          DATE NOT NULL,
  name          TEXT NOT NULL,
  merchant_name TEXT,
  amount        NUMERIC(14,2) NOT NULL,
  category      TEXT NOT NULL,
  user_category TEXT,
  pending       BOOLEAN NOT NULL DEFAULT false,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tx_user_date_idx ON transactions(user_id, date DESC);
CREATE INDEX IF NOT EXISTS tx_account_idx ON transactions(account_id);
CREATE INDEX IF NOT EXISTS tx_merchant_idx ON transactions(user_id, merchant_name);

-- Plaid's transaction_id is the identity /transactions/sync uses for its
-- added / modified / removed arrays. Unique, so a replayed page of updates
-- upserts rather than duplicating.
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS plaid_transaction_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS tx_plaid_uniq
  ON transactions(plaid_transaction_id) WHERE plaid_transaction_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS subscriptions (
  id            BIGSERIAL PRIMARY KEY,
  user_id       BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_id    BIGINT REFERENCES accounts(id) ON DELETE SET NULL,
  merchant_name TEXT NOT NULL,
  amount        NUMERIC(14,2) NOT NULL,
  frequency     TEXT NOT NULL,              -- weekly | biweekly | monthly | quarterly | yearly
  category      TEXT NOT NULL DEFAULT 'Subscriptions',
  last_date     DATE NOT NULL,
  next_date     DATE NOT NULL,
  occurrences   INT NOT NULL DEFAULT 0,
  confidence    NUMERIC(4,3) NOT NULL DEFAULT 0,
  source        TEXT NOT NULL DEFAULT 'detected',   -- detected | manual
  status        TEXT NOT NULL DEFAULT 'active',     -- active | ignored | cancelled
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, merchant_name)
);
CREATE INDEX IF NOT EXISTS subs_user_idx ON subscriptions(user_id, status);
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'subscription';

CREATE TABLE IF NOT EXISTS paydays (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source      TEXT NOT NULL,
  amount      NUMERIC(14,2) NOT NULL,
  frequency   TEXT NOT NULL,
  last_date   DATE NOT NULL,
  next_date   DATE NOT NULL,
  occurrences INT NOT NULL DEFAULT 0,
  confidence  NUMERIC(4,3) NOT NULL DEFAULT 0,
  status      TEXT NOT NULL DEFAULT 'active',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, source)
);

CREATE TABLE IF NOT EXISTS notifications (
  id         BIGSERIAL PRIMARY KEY,
  user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type       TEXT NOT NULL,   -- new_subscription | upcoming_payment | unusual_transaction | payday
  title      TEXT NOT NULL,
  body       TEXT NOT NULL,
  ref_key    TEXT NOT NULL,   -- dedupe key so re-syncing doesn't duplicate alerts
  read       BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, ref_key)
);
CREATE INDEX IF NOT EXISTS notif_user_idx ON notifications(user_id, read, created_at DESC);
`;

/**
 * Applies the schema once per process.
 *
 * The cached promise is keyed on the schema text so editing SCHEMA during
 * `next dev` re-runs it — otherwise the memo on globalThis survives the module
 * reload and new columns never land.
 *
 * The DDL runs under a session-level advisory lock because serverless cold
 * starts arrive in parallel: `CREATE INDEX IF NOT EXISTS` issued concurrently
 * by several instances can deadlock against each other, and the first request
 * after a deploy is exactly when that happens. The lock serializes them; every
 * statement is idempotent, so the losers are no-ops.
 */
const SCHEMA_LOCK_KEY = 8_147_326_401;

function ready() {
  // Surfaced on first real database use rather than at import — see the note
  // on `misconfiguration`.
  if (misconfiguration) return Promise.reject(misconfiguration);

  const hash = String(SCHEMA.length) + ":" + SCHEMA.slice(-120);
  if (!globalForDb.schemaReady || globalForDb.schemaHash !== hash) {
    globalForDb.schemaHash = hash;
    globalForDb.schemaReady = applySchema().catch((e) => {
      // Let the next request retry rather than caching a failure forever.
      globalForDb.schemaReady = undefined;
      globalForDb.schemaHash = undefined;
      throw e;
    });
  }
  return globalForDb.schemaReady;
}

async function applySchema() {
  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock($1)", [SCHEMA_LOCK_KEY]);
    try {
      await client.query(SCHEMA);
    } finally {
      await client.query("SELECT pg_advisory_unlock($1)", [SCHEMA_LOCK_KEY]);
    }
  } finally {
    client.release();
  }
}

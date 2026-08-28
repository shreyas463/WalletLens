"use client";

import * as React from "react";
import { Card, Input, Select, Button, Badge, Avatar, EmptyState, RowSkeleton, cx } from "./ui";
import { IconSearch, IconList, IconCheck } from "./icons";
import { money, formatDay, formatDayFull, categoryColor } from "@/lib/format";

export type Tx = {
  id: number;
  date: string;
  name: string;
  merchant_name: string | null;
  amount: number;
  category: string;
  user_category: string | null;
  pending: boolean;
  account_name: string;
  mask: string;
  subtype: string;
  institution_name: string;
  logo_color: string;
};

type AccountOption = { id: number; name: string; mask: string; institution_name: string };

const PAGE = 50;

/** Buckets an already date-sorted list into [date, transactions] pairs,
 *  preserving the server's ordering rather than re-sorting client-side. */
function groupByDay(txs: Tx[]): [string, Tx[]][] {
  const out: [string, Tx[]][] = [];
  for (const t of txs) {
    const last = out[out.length - 1];
    if (last && last[0] === t.date) last[1].push(t);
    else out.push([t.date, [t]]);
  }
  return out;
}

export function TransactionsView({
  categories,
  accounts,
  initialCategory,
}: {
  categories: string[];
  accounts: AccountOption[];
  initialCategory?: string;
}) {
  // One object rather than four useStates so that changing a filter and
  // resetting the offset happen in a single update. As separate values the
  // reset had to run from an effect, which meant a filter change fired one
  // request at the old offset and a second at offset 0 — two round trips, and
  // whichever resolved last won, so the stale one could land on top.
  const [filters, setFilters] = React.useState({
    search: "",
    category: initialCategory ?? "",
    accountId: "",
    direction: "",
  });
  const { search, category, accountId, direction } = filters;
  const [debounced, setDebounced] = React.useState("");
  const [offset, setOffset] = React.useState(0);

  const setFilter = React.useCallback((patch: Partial<typeof filters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setOffset(0);
  }, []);

  const [data, setData] = React.useState<{
    transactions: Tx[];
    total: number;
    spendingTotal: number;
    incomeTotal: number;
  } | null>(null);
  const [loading, setLoading] = React.useState(true);

  // The committed search term trails the typed one, and lands together with the
  // offset reset so the pair is always consistent.
  React.useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(search);
      setOffset(0);
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  // Responses can arrive out of order — a broad query started first may resolve
  // after the narrow one that replaced it. Only the newest request may write.
  const latestRequest = React.useRef(0);

  const load = React.useCallback(async () => {
    const requestId = ++latestRequest.current;
    setLoading(true);
    const params = new URLSearchParams();
    if (debounced) params.set("search", debounced);
    if (category) params.set("category", category);
    if (accountId) params.set("accountId", accountId);
    if (direction) params.set("direction", direction);
    params.set("limit", String(PAGE));
    params.set("offset", String(offset));

    try {
      const res = await fetch(`/api/transactions?${params}`);
      const json = await res.json();
      if (requestId !== latestRequest.current) return;
      setData(json);
    } finally {
      if (requestId === latestRequest.current) setLoading(false);
    }
  }, [debounced, category, accountId, direction, offset]);

  React.useEffect(() => {
    load();
  }, [load]);

  const filtersActive = Boolean(debounced || category || accountId || direction);
  const txs = data?.transactions ?? [];
  const total = data?.total ?? 0;

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <Card className="p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative sm:col-span-2 lg:col-span-1">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]">
              <IconSearch size={16} />
            </span>
            <Input
              value={search}
              onChange={(e) => setFilter({ search: e.target.value })}
              placeholder="Search merchants"
              className="pl-9"
              aria-label="Search transactions"
            />
          </div>

          <Select
            value={category}
            onChange={(e) => setFilter({ category: e.target.value })}
            aria-label="Filter by category"
          >
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </Select>

          <Select
            value={accountId}
            onChange={(e) => setFilter({ accountId: e.target.value })}
            aria-label="Filter by account"
          >
            <option value="">All accounts</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.institution_name} {a.name} ••{a.mask}
              </option>
            ))}
          </Select>

          <Select
            value={direction}
            onChange={(e) => setFilter({ direction: e.target.value })}
            aria-label="Filter by direction"
          >
            <option value="">Money in and out</option>
            <option value="spending">Money out</option>
            <option value="income">Money in</option>
          </Select>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-[var(--text-secondary)]">
          <span>
            <span className="tnum font-semibold text-[var(--text-primary)]">{total}</span>{" "}
            transaction{total === 1 ? "" : "s"}
          </span>
          {data ? (
            <>
              <span>
                Out{" "}
                <span className="tnum font-semibold text-[var(--text-primary)]">
                  {money(data.spendingTotal, { cents: false })}
                </span>
              </span>
              <span>
                In{" "}
                <span className="tnum font-semibold text-[var(--positive)]">
                  {money(data.incomeTotal, { cents: false })}
                </span>
              </span>
            </>
          ) : null}
          {filtersActive ? (
            <button
              onClick={() =>
                setFilter({ search: "", category: "", accountId: "", direction: "" })
              }
              className="ml-auto text-[13px] font-medium text-[var(--accent)] hover:underline"
            >
              Clear filters
            </button>
          ) : null}
        </div>
      </Card>

      <Card className="overflow-hidden">
        {loading && !data ? (
          <div className="divide-y">
            {Array.from({ length: 8 }, (_, i) => (
              <RowSkeleton key={i} />
            ))}
          </div>
        ) : txs.length === 0 ? (
          <EmptyState
            icon={<IconList size={22} />}
            title="No transactions match"
            body={
              filtersActive
                ? "Try widening your filters or clearing the search."
                : "Connect an account to pull in transaction history."
            }
          />
        ) : (
          // Grouped by day with a running daily total, rather than a flat feed —
          // "what did I spend on Tuesday" is the question people actually ask.
          <div className={cx("transition-opacity", loading && "opacity-60")}>
            {groupByDay(txs).map(([date, entries]) => {
              const dayOut = entries
                .filter((e) => e.amount > 0)
                .reduce((sum, e) => sum + e.amount, 0);
              return (
                <section key={date}>
                  {/* Not sticky: the enclosing Card uses overflow-hidden to clip
                      its rounded corners, and any clipping ancestor silently
                      disables position:sticky — the header would just scroll
                      away under the app bar. Plain headers group just as well. */}
                  <header className="flex items-baseline justify-between border-y bg-[var(--surface-2)]/60 px-4 py-2 sm:px-5">
                    <span className="text-[12px] font-semibold text-[var(--text-secondary)]">
                      {formatDayFull(date)}
                    </span>
                    {dayOut > 0 ? (
                      <span className="tnum text-[12px] text-[var(--text-muted)]">
                        −{money(dayOut, { cents: false })}
                      </span>
                    ) : null}
                  </header>
                  <div className="divide-y">
                    {entries.map((t) => (
                      <TxRow key={t.id} tx={t} categories={categories} onChanged={load} />
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </Card>

      {total > PAGE ? (
        <div className="flex items-center justify-between">
          <Button
            size="sm"
            onClick={() => setOffset(Math.max(0, offset - PAGE))}
            disabled={offset === 0 || loading}
          >
            Previous
          </Button>
          <span className="tnum text-[13px] text-[var(--text-muted)]">
            {offset + 1}–{Math.min(offset + PAGE, total)} of {total}
          </span>
          <Button
            size="sm"
            onClick={() => setOffset(offset + PAGE)}
            disabled={offset + PAGE >= total || loading}
          >
            Next
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function TxRow({
  tx,
  categories,
  onChanged,
}: {
  tx: Tx;
  categories: string[];
  onChanged: () => void;
}) {
  const [editing, setEditing] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const category = tx.user_category ?? tx.category;

  async function save(next: string, applyToAll: boolean) {
    setSaving(true);
    try {
      await fetch(`/api/transactions/${tx.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ category: next, applyToAll }),
      });
      setEditing(false);
      onChanged();
    } finally {
      setSaving(false);
    }
  }

  const categoryChip = (
    <button
      onClick={() => setEditing(true)}
      title="Change category"
      className="flex items-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-[12px] text-[var(--text-secondary)] transition-colors hover:border-[var(--border)] hover:bg-[var(--surface-1)]"
    >
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: categoryColor(category) }} />
      {category}
      {tx.user_category ? (
        <span className="text-[var(--text-muted)]" title="You set this category">✎</span>
      ) : null}
    </button>
  );

  return (
    <div className="px-4 py-3 transition-colors hover:bg-[var(--surface-2)]/50 sm:px-5">
      <div className="flex items-center gap-3">
        <Avatar name={tx.merchant_name ?? tx.name} color={tx.logo_color} size={38} />

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate text-[13px] font-medium">{tx.merchant_name ?? tx.name}</p>
            {tx.pending ? <Badge tone="warning">Pending</Badge> : null}
          </div>
          <p className="truncate text-[12px] text-[var(--text-muted)]">
            {/* The date lives in the group header now, so the row shows account only. */}
            {tx.account_name} ••{tx.mask}
          </p>
          {/* On narrow screens the category moves under the merchant rather
              than disappearing — it has to stay tappable on a phone. */}
          {!editing ? <div className="mt-1 -ml-2 sm:hidden">{categoryChip}</div> : null}
        </div>

        {!editing ? <div className="hidden shrink-0 sm:block">{categoryChip}</div> : null}

        <span
          className={cx(
            "tnum w-24 shrink-0 text-right text-[13px] font-semibold",
            tx.amount < 0 ? "text-[var(--positive)]" : "text-[var(--text-primary)]",
          )}
        >
          {tx.amount < 0 ? "+" : "−"}
          {money(Math.abs(tx.amount))}
        </span>
      </div>

      {editing ? (
        <div className="mt-3 border-t pt-3">
          <CategoryEditor
            categories={categories}
            current={category}
            saving={saving}
            onCancel={() => setEditing(false)}
            onSave={save}
          />
        </div>
      ) : null}
    </div>
  );
}

function CategoryEditor({
  categories,
  current,
  saving,
  onCancel,
  onSave,
}: {
  categories: string[];
  current: string;
  saving: boolean;
  onCancel: () => void;
  onSave: (category: string, applyToAll: boolean) => void;
}) {
  const [value, setValue] = React.useState(current);
  const [applyToAll, setApplyToAll] = React.useState(false);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select
        value={value}
        onChange={(e) => setValue(e.target.value)}
        autoFocus
        className="h-9 w-44 text-[13px]"
        aria-label="Category"
      >
        {categories.map((c) => (
          <option key={c} value={c}>{c}</option>
        ))}
      </Select>

      <label className="flex cursor-pointer items-center gap-1.5 text-[12px] text-[var(--text-secondary)]">
        <input
          type="checkbox"
          checked={applyToAll}
          onChange={(e) => setApplyToAll(e.target.checked)}
          className="h-3.5 w-3.5 accent-[var(--accent)]"
        />
        Apply to all from this merchant
      </label>

      <div className="ml-auto flex items-center gap-2">
        <button
          onClick={onCancel}
          className="text-[13px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
        >
          Cancel
        </button>
        <Button size="sm" variant="primary" loading={saving} onClick={() => onSave(value, applyToAll)}>
          {!saving ? <IconCheck size={14} /> : null} Save
        </Button>
      </div>
    </div>
  );
}

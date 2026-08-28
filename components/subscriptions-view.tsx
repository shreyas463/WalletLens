"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Card, CardHeader, Button, Badge, Avatar, EmptyState, Modal, Input, Select, Label, cx,
} from "./ui";
import { IconRepeat, IconPlus, IconTrash } from "./icons";
import { money, formatDay, relativeDay, parseDay, daysUntil, FREQ_LABEL } from "@/lib/format";

export type Subscription = {
  id: number;
  merchant_name: string;
  amount: number;
  frequency: string;
  category: string;
  kind: "subscription" | "bill";
  last_date: string;
  next_date: string;
  occurrences: number;
  confidence: number;
  source: "detected" | "manual";
  status: "active" | "ignored" | "cancelled";
  account_name: string | null;
  mask: string | null;
  institution_name: string | null;
  logo_color: string | null;
  annual_cost: number;
};

type Tab = "subscription" | "bill" | "ignored";

export function SubscriptionsView({
  subscriptions,
  accounts,
  today,
}: {
  subscriptions: Subscription[];
  accounts: { id: number; name: string; mask: string; institution_name: string }[];
  /** Server's date, so the "charges in N days" badge reads the same before and
   *  after hydration. Reading the clock here instead put the server (UTC) and a
   *  browser west of it on different days. */
  today: string;
}) {
  const router = useRouter();
  const [tab, setTab] = React.useState<Tab>("subscription");
  const [adding, setAdding] = React.useState(false);

  const active = subscriptions.filter((s) => s.status === "active");
  const subs = active.filter((s) => s.kind === "subscription");
  const bills = active.filter((s) => s.kind === "bill");
  const ignored = subscriptions.filter((s) => s.status !== "active");

  const [sort, setSort] = React.useState<"cost" | "next">("cost");

  // Plain sort rather than useMemo: `base` is derived from .filter() above and
  // so is a new array on every render, which meant the memo recomputed every
  // time anyway while implying it did not. These lists are a handful of rows.
  const base = tab === "subscription" ? subs : tab === "bill" ? bills : ignored;
  const rows = [...base].sort((a, b) =>
    sort === "next"
      ? a.next_date.localeCompare(b.next_date) || b.annual_cost - a.annual_cost
      : b.annual_cost - a.annual_cost,
  );

  const monthly = (list: Subscription[]) =>
    list.reduce((sum, s) => sum + s.annual_cost / 12, 0);

  const tabs: { key: Tab; label: string; count: number }[] = [
    { key: "subscription", label: "Subscriptions", count: subs.length },
    { key: "bill", label: "Bills", count: bills.length },
    { key: "ignored", label: "Ignored", count: ignored.length },
  ];

  const subsAnnual = subs.reduce((sum, s) => sum + s.annual_cost, 0);

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {subs.length > 0 ? (
        <div className="overflow-hidden rounded-2xl border bg-[var(--surface-1)] shadow-[var(--shadow)]">
          <div className="flex flex-wrap items-center gap-4 bg-[var(--accent-soft)] px-5 py-4">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] text-[var(--on-accent)]">
              <IconRepeat size={21} />
            </span>
            <div className="min-w-[12rem] flex-1">
              <p className="text-[15px] font-semibold text-[var(--text-primary)]">
                {subs.length} subscription{subs.length === 1 ? "" : "s"} costing{" "}
                <span className="tnum text-[var(--accent-ink)]">
                  {money(subsAnnual, { cents: false })}
                </span>{" "}
                a year
              </p>
              <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">
                Cancelling the ones you don&apos;t use is the fastest money you&apos;ll ever find.
                Bills are listed separately — those aren&apos;t optional.
              </p>
            </div>
          </div>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <SummaryTile
          label="Subscriptions"
          monthly={monthly(subs)}
          count={subs.length}
          accent="var(--series-1)"
        />
        <SummaryTile
          label="Bills"
          monthly={monthly(bills)}
          count={bills.length}
          accent="var(--series-4)"
        />
        <SummaryTile
          label="Total recurring"
          monthly={monthly(subs) + monthly(bills)}
          count={subs.length + bills.length}
          accent="var(--series-3)"
        />
      </div>

      <Card>
        <CardHeader
          title={
            <div className="flex items-center gap-1">
              {tabs.map((t) => (
                <button
                  key={t.key}
                  onClick={() => setTab(t.key)}
                  className={cx(
                    "rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors",
                    tab === t.key
                      ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "text-[var(--text-secondary)] hover:bg-[var(--surface-2)]",
                  )}
                >
                  {t.label}
                  <span className="ml-1.5 text-[11px] opacity-70">{t.count}</span>
                </button>
              ))}
            </div>
          }
          action={
            <div className="flex items-center gap-2">
              <Select
                value={sort}
                onChange={(e) => setSort(e.target.value as "cost" | "next")}
                aria-label="Sort subscriptions"
                className="h-8 w-36 text-[12px]"
              >
                <option value="cost">Highest cost</option>
                <option value="next">Next charge</option>
              </Select>
              <Button size="sm" onClick={() => setAdding(true)}>
                <IconPlus size={15} /> Add
              </Button>
            </div>
          }
        />

        <div className="divide-y">
          {rows.length === 0 ? (
            <EmptyState
              icon={<IconRepeat size={22} />}
              title={
                tab === "ignored"
                  ? "Nothing ignored"
                  : tab === "bill"
                    ? "No recurring bills found"
                    : "No subscriptions found"
              }
              body={
                tab === "ignored"
                  ? "Subscriptions you ignore will collect here."
                  : "WalletLens needs at least three charges from the same merchant before it calls something recurring. Add one manually if you know it's there."
              }
              action={
                tab !== "ignored" ? (
                  <Button size="sm" onClick={() => setAdding(true)}>
                    <IconPlus size={15} /> Add manually
                  </Button>
                ) : undefined
              }
            />
          ) : (
            rows.map((s) => (
              <SubscriptionRow key={s.id} sub={s} today={today} onChanged={() => router.refresh()} />
            ))
          )}
        </div>
      </Card>

      <AddSubscriptionModal
        open={adding}
        onClose={() => setAdding(false)}
        accounts={accounts}
        onAdded={() => router.refresh()}
      />
    </div>
  );
}

function SummaryTile({
  label,
  monthly,
  count,
  accent,
}: {
  label: string;
  monthly: number;
  count: number;
  accent: string;
}) {
  return (
    <div className="rounded-2xl border bg-[var(--surface-1)] p-5 shadow-[var(--shadow)]">
      <div className="flex items-center gap-2">
        <span className="h-2 w-2 rounded-full" style={{ background: accent }} />
        <p className="text-[13px] font-medium text-[var(--text-secondary)]">{label}</p>
      </div>
      <p className="tnum mt-2 text-[24px] font-semibold leading-none tracking-tight">
        {money(monthly, { cents: false })}
        <span className="text-[14px] font-normal text-[var(--text-muted)]">/mo</span>
      </p>
      <p className="mt-2 text-[12px] text-[var(--text-muted)]">
        {count} active · {money(monthly * 12, { cents: false })} a year
      </p>
    </div>
  );
}

function SubscriptionRow({
  sub,
  today,
  onChanged,
}: {
  sub: Subscription;
  today: string;
  onChanged: () => void;
}) {
  const [busy, setBusy] = React.useState(false);
  const ignored = sub.status !== "active";

  async function patch(body: Record<string, unknown>) {
    setBusy(true);
    try {
      await fetch(`/api/subscriptions/${sub.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await fetch(`/api/subscriptions/${sub.id}`, { method: "DELETE" });
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  const soon = !ignored && daysUntil(sub.next_date, today) <= 5;

  return (
    <div className={cx("flex flex-wrap items-center gap-3 px-5 py-4", ignored && "opacity-60")}>
      <Avatar name={sub.merchant_name} color={sub.logo_color ?? undefined} size={40} />

      <div className="min-w-[10rem] flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-[14px] font-medium">{sub.merchant_name}</p>
          {sub.source === "manual" ? <Badge>Added by you</Badge> : null}
          {soon ? (
            <Badge tone="warning">{relativeDay(sub.next_date, parseDay(today))}</Badge>
          ) : null}
        </div>
        <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
          {FREQ_LABEL[sub.frequency] ?? sub.frequency} · {sub.category}
          {sub.account_name ? ` · ${sub.account_name} ••${sub.mask}` : ""}
        </p>
        <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
          {ignored
            ? `Last charged ${formatDay(sub.last_date)}`
            : `Next ${formatDay(sub.next_date)} · seen ${sub.occurrences} times`}
        </p>
      </div>

      <div className="text-right">
        <p className="tnum text-[15px] font-semibold">{money(sub.amount)}</p>
        <p className="tnum text-[12px] text-[var(--text-muted)]">
          {money(sub.annual_cost, { cents: false })}/yr
        </p>
      </div>

      <div className="flex items-center gap-1">
        {ignored ? (
          <Button size="sm" variant="ghost" onClick={() => patch({ status: "active" })} loading={busy}>
            Restore
          </Button>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => patch({ status: "ignored" })} loading={busy}>
            Ignore
          </Button>
        )}
        {sub.source === "manual" ? (
          <button
            onClick={remove}
            disabled={busy}
            aria-label={`Delete ${sub.merchant_name}`}
            title="Delete"
            className="rounded-lg p-2 text-[var(--text-muted)] transition-colors hover:bg-[var(--negative-soft)] hover:text-[var(--negative)]"
          >
            <IconTrash size={15} />
          </button>
        ) : null}
      </div>
    </div>
  );
}

function AddSubscriptionModal({
  open,
  onClose,
  accounts,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  accounts: { id: number; name: string; mask: string; institution_name: string }[];
  onAdded: () => void;
}) {
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const formRef = React.useRef<HTMLFormElement>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const f = new FormData(e.currentTarget);

    try {
      const res = await fetch("/api/subscriptions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          merchant_name: f.get("merchant_name"),
          amount: Number(f.get("amount")),
          frequency: f.get("frequency"),
          category: f.get("category"),
          next_date: f.get("next_date") || undefined,
          account_id: f.get("account_id") ? Number(f.get("account_id")) : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not add that subscription");
      formRef.current?.reset();
      onAdded();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add that subscription");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Add a subscription">
      <form ref={formRef} onSubmit={submit} className="space-y-4" id="add-sub-form">
        <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
          Track something the detector hasn&apos;t seen enough times yet — a new signup, or a
          charge that hits a card you haven&apos;t linked.
        </p>

        <div>
          <Label htmlFor="merchant_name">Merchant</Label>
          <Input id="merchant_name" name="merchant_name" required placeholder="Disney+" />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="amount">Amount</Label>
            <Input
              id="amount"
              name="amount"
              type="number"
              step="0.01"
              min="0.01"
              required
              placeholder="9.99"
            />
          </div>
          <div>
            <Label htmlFor="frequency">Billed</Label>
            <Select id="frequency" name="frequency" defaultValue="monthly">
              <option value="weekly">Weekly</option>
              <option value="biweekly">Every 2 weeks</option>
              <option value="monthly">Monthly</option>
              <option value="quarterly">Quarterly</option>
              <option value="yearly">Yearly</option>
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="category">Category</Label>
            <Select id="category" name="category" defaultValue="Subscriptions">
              {["Subscriptions", "Software", "Entertainment", "Health & Fitness",
                "Utilities", "Phone", "Insurance", "Rent", "Other"].map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="next_date">Next charge</Label>
            <Input id="next_date" name="next_date" type="date" />
          </div>
        </div>

        {accounts.length ? (
          <div>
            <Label htmlFor="account_id">Account</Label>
            <Select id="account_id" name="account_id" defaultValue="">
              <option value="">Not specified</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.institution_name} {a.name} ••{a.mask}
                </option>
              ))}
            </Select>
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="rounded-lg bg-[var(--negative-soft)] px-3 py-2 text-[13px] text-[var(--negative)]">
            {error}
          </p>
        ) : null}

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" loading={saving}>Add subscription</Button>
        </div>
      </form>
    </Modal>
  );
}

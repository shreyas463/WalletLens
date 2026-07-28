"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Card, CardHeader, Button, Badge, Avatar, Modal, cx } from "./ui";
import { ConnectBank } from "./connect-bank";
import { IconPlus, IconBank } from "./icons";
import { money } from "@/lib/format";

export type Account = {
  id: number;
  name: string;
  type: string;
  subtype: string;
  mask: string;
  current_balance: number;
  available_balance: number | null;
  credit_limit: number | null;
  item_id: number;
  institution_name: string;
  logo_color: string;
  transaction_count: number;
};

export function AccountsView({ accounts }: { accounts: Account[] }) {
  const router = useRouter();
  const params = useSearchParams();
  // /accounts?connect=1 lands here straight from signup.
  const [connectOpen, setConnectOpen] = React.useState(params.get("connect") === "1");
  const [removing, setRemoving] = React.useState<{ itemId: number; name: string } | null>(null);
  const [busy, setBusy] = React.useState(false);

  const byItem = new Map<number, { name: string; color: string; accounts: Account[] }>();
  for (const a of accounts) {
    const entry = byItem.get(a.item_id);
    if (entry) entry.accounts.push(a);
    else byItem.set(a.item_id, { name: a.institution_name, color: a.logo_color, accounts: [a] });
  }

  const cash = accounts
    .filter((a) => a.type === "depository")
    .reduce((s, a) => s + a.current_balance, 0);
  const debt = accounts
    .filter((a) => a.type === "credit")
    .reduce((s, a) => s + a.current_balance, 0);

  async function disconnect() {
    if (!removing) return;
    setBusy(true);
    try {
      await fetch(`/api/items/${removing.itemId}`, { method: "DELETE" });
      setRemoving(null);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <Tile label="Cash and savings" value={cash} />
        <Tile label="Card balances" value={debt} tone={debt > 0 ? "negative" : "neutral"} />
        <Tile label="Net" value={cash - debt} />
      </div>

      {[...byItem.entries()].map(([itemId, item]) => (
        <Card key={itemId}>
          <CardHeader
            title={
              <span className="flex items-center gap-2.5">
                <Avatar name={item.name} color={item.color} size={30} />
                {item.name}
              </span>
            }
            subtitle={`${item.accounts.length} account${item.accounts.length === 1 ? "" : "s"} · ${item.accounts.reduce((s, a) => s + a.transaction_count, 0).toLocaleString()} transactions`}
            action={
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setRemoving({ itemId, name: item.name })}
              >
                Disconnect
              </Button>
            }
          />
          <div className="divide-y">
            {item.accounts.map((a) => {
              const isCredit = a.type === "credit";
              const utilization =
                isCredit && a.credit_limit
                  ? Math.min((a.current_balance / a.credit_limit) * 100, 100)
                  : null;
              return (
                <div key={a.id} className="px-5 py-4">
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-[14px] font-medium">{a.name}</p>
                        <Badge>{labelFor(a.subtype)}</Badge>
                      </div>
                      <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                        ••••{a.mask}
                        {isCredit && a.credit_limit
                          ? ` · ${money(a.available_balance ?? 0, { cents: false })} available of ${money(a.credit_limit, { cents: false })}`
                          : ""}
                      </p>
                    </div>
                    <p
                      className={cx(
                        "tnum shrink-0 text-[16px] font-semibold",
                        isCredit && a.current_balance > 0 && "text-[var(--negative)]",
                      )}
                    >
                      {isCredit && a.current_balance > 0 ? "−" : ""}
                      {money(a.current_balance)}
                    </p>
                  </div>

                  {utilization !== null ? (
                    <div className="mt-3">
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max(utilization, 2)}%`,
                            background:
                              utilization > 70 ? "var(--negative)"
                              : utilization > 30 ? "var(--warning)"
                              : "var(--positive)",
                          }}
                        />
                      </div>
                      <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
                        {utilization.toFixed(0)}% of your limit used
                      </p>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </Card>
      ))}

      <Card>
        <button
          onClick={() => setConnectOpen(true)}
          className="flex w-full items-center gap-3 px-5 py-5 text-left transition-colors hover:bg-[var(--surface-2)]/60"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <IconPlus size={19} />
          </span>
          <span>
            <span className="block text-[14px] font-medium">Connect another account</span>
            <span className="block text-[12px] text-[var(--text-muted)]">
              More history means better subscription detection
            </span>
          </span>
        </button>
      </Card>

      <ConnectBank open={connectOpen} onClose={() => setConnectOpen(false)} />

      <Modal
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title={`Disconnect ${removing?.name ?? ""}?`}
        footer={
          <>
            <Button onClick={() => setRemoving(null)}>Cancel</Button>
            <Button variant="danger" onClick={disconnect} loading={busy}>
              Disconnect
            </Button>
          </>
        }
      >
        <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
          This removes every account, transaction, and detected subscription that came from{" "}
          {removing?.name}. Anything you added manually stays.
        </p>
      </Modal>
    </div>
  );
}

function labelFor(subtype: string) {
  return subtype === "credit card" ? "Credit card"
    : subtype === "savings" ? "Savings"
    : "Checking";
}

function Tile({
  label,
  value,
  tone = "neutral",
}: {
  label: string;
  value: number;
  tone?: "neutral" | "negative";
}) {
  return (
    <div className="rounded-2xl border bg-[var(--surface-1)] p-5 shadow-[var(--shadow)]">
      <p className="text-[13px] font-medium text-[var(--text-secondary)]">{label}</p>
      <p
        className={cx(
          "tnum mt-2 text-[24px] font-semibold leading-none tracking-tight",
          tone === "negative" && "text-[var(--negative)]",
        )}
      >
        {money(value, { cents: false })}
      </p>
    </div>
  );
}

"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Modal, Button, Avatar, Spinner, cx } from "./ui";
import { IconCheck } from "./icons";

type Institution = { id: string; name: string; color: string; linked: boolean };

/**
 * Institution picker. Stands in for Plaid Link — same job (choose a bank, hand
 * back a linked item), so the surrounding flow won't change when Plaid is
 * wired in.
 */
export function ConnectBank({
  open,
  onClose,
  onConnected,
}: {
  open: boolean;
  onClose: () => void;
  onConnected?: () => void;
}) {
  const router = useRouter();
  const [institutions, setInstitutions] = React.useState<Institution[] | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setError(null);
    fetch("/api/institutions")
      .then((r) => r.json())
      .then((d) => setInstitutions(d.institutions ?? []))
      .catch(() => setError("Could not load the bank list"));
  }, [open]);

  async function connect(id: string) {
    setBusy(id);
    setError(null);
    try {
      const res = await fetch("/api/connect", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ institutionId: id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not connect that bank");
      onConnected?.();
      onClose();
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not connect that bank");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Connect an account">
      <p className="mb-4 text-[13px] leading-relaxed text-[var(--text-secondary)]">
        Pick an institution to link. This build uses a sandbox provider that generates
        nine months of realistic history — no real bank credentials are involved.
      </p>

      {error ? (
        <p role="alert" className="mb-3 rounded-lg bg-[var(--negative-soft)] px-3 py-2 text-[13px] text-[var(--negative)]">
          {error}
        </p>
      ) : null}

      {institutions === null ? (
        <div className="flex items-center justify-center py-10 text-[var(--text-muted)]">
          <Spinner />
        </div>
      ) : (
        <div className="space-y-1.5">
          {institutions.map((inst) => (
            <button
              key={inst.id}
              onClick={() => !inst.linked && connect(inst.id)}
              disabled={inst.linked || busy !== null}
              className={cx(
                "flex w-full items-center gap-3 rounded-xl border p-3 text-left transition-colors",
                inst.linked
                  ? "cursor-default opacity-60"
                  : "hover:bg-[var(--surface-2)] disabled:opacity-50",
              )}
            >
              <Avatar name={inst.name} color={inst.color} size={38} />
              <span className="flex-1 text-[14px] font-medium">{inst.name}</span>
              {busy === inst.id ? (
                <Spinner className="text-[var(--text-muted)]" />
              ) : inst.linked ? (
                <span className="flex items-center gap-1 text-[12px] font-medium text-[var(--positive)]">
                  <IconCheck size={14} /> Connected
                </span>
              ) : (
                <span className="text-[12px] font-medium text-[var(--accent)]">Connect</span>
              )}
            </button>
          ))}
        </div>
      )}
    </Modal>
  );
}

/** Button + modal pair, for pages that just need "add an account". */
export function ConnectButton({
  variant = "primary",
  label = "Connect an account",
}: {
  variant?: "primary" | "secondary";
  label?: string;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button variant={variant} onClick={() => setOpen(true)}>
        {label}
      </Button>
      <ConnectBank open={open} onClose={() => setOpen(false)} />
    </>
  );
}

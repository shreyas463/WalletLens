"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { usePlaidLink } from "react-plaid-link";
import { Button, Spinner } from "./ui";

/**
 * Bank linking via Plaid Link.
 *
 * The user authenticates with their bank inside Plaid's own iframe — their
 * credentials never reach this server. Link hands back a short-lived
 * public_token, which the server exchanges for a long-lived access token and
 * stores encrypted.
 *
 * The link token is fetched only when the user actually clicks, rather than on
 * mount: it expires in a few hours, and minting one per page view would burn
 * paid API calls for people who never link anything.
 *
 * The flow lives in a hook rather than inside the button because the trigger is
 * not always a button — on the accounts page the whole "connect another bank"
 * row is the target, and a row cannot contain a button and still be one.
 */
export function useBankConnect({
  autoOpen = false,
  configured = true,
}: {
  autoOpen?: boolean;
  /** False when the deployment has no Plaid keys. The flow cannot start, so it
   *  is never offered — see SetupNotice for what the user is shown instead. */
  configured?: boolean;
} = {}) {
  const router = useRouter();
  const [linkToken, setLinkToken] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState<"idle" | "preparing" | "importing">("idle");
  const [error, setError] = React.useState<string | null>(null);

  // Link types public_token as nullable; treat a missing one as a failed link
  // rather than posting "null" to the exchange endpoint.
  const onSuccess = React.useCallback(
    async (publicToken: string | null) => {
      if (!publicToken) {
        setError("Bank connection did not complete");
        setStatus("idle");
        setLinkToken(null);
        return;
      }
      setStatus("importing");
      setError(null);
      try {
        const res = await fetch("/api/plaid/exchange", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ public_token: publicToken }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Could not import that account");
        router.refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not import that account");
      } finally {
        setStatus("idle");
        setLinkToken(null);
      }
    },
    [router],
  );

  const { open, ready } = usePlaidLink({
    token: linkToken,
    onSuccess,
    onExit: (err) => {
      // A user closing Link deliberately is not an error worth showing.
      if (err) setError(err.display_message ?? err.error_message ?? "Bank connection cancelled");
      setStatus("idle");
      setLinkToken(null);
    },
  });

  // Link can only be opened once its token has loaded, so opening is deferred
  // to this effect rather than being called straight after the fetch.
  React.useEffect(() => {
    if (linkToken && ready && status === "preparing") open();
  }, [linkToken, ready, status, open]);

  const start = React.useCallback(async () => {
    if (!configured) return;
    setStatus("preparing");
    setError(null);
    try {
      const res = await fetch("/api/plaid/link-token", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not start the bank connection");
      setLinkToken(data.link_token);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start the bank connection");
      setStatus("idle");
    }
  }, [configured]);

  // Kick the flow off once for the post-signup arrival. A ref rather than a
  // dependency on `start`, which would otherwise reopen Link whenever the
  // callback identity changed.
  const autoStarted = React.useRef(false);
  React.useEffect(() => {
    if (!autoOpen || autoStarted.current) return;
    autoStarted.current = true;

    // Drop the ?connect=1 marker so reloading the page doesn't reopen Link.
    // replaceState rather than router.replace: Next integrates with it and it
    // updates the URL without a navigation, so the in-flight Link flow below
    // is not disturbed. This runs even when Plaid is unconfigured — the marker
    // is stale either way and should not survive a reload.
    const url = new URL(window.location.href);
    if (url.searchParams.has("connect")) {
      url.searchParams.delete("connect");
      window.history.replaceState(null, "", url.pathname + url.search);
    }

    if (configured) start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpen]);

  return {
    start,
    status,
    error,
    busy: status !== "idle",
    /** Copy for a trigger that reflects what the flow is currently doing. */
    busyLabel: status === "importing" ? "Importing history…" : "Opening…",
  };
}

export function ConnectButton({
  variant = "primary",
  label = "Connect a bank",
  autoOpen = false,
  configured = true,
}: {
  variant?: "primary" | "secondary";
  label?: string;
  /** Start the flow on mount, for the post-signup redirect that exists to put
   *  the user straight into linking. Fires once — an exit or a failure leaves
   *  the button for them to press again rather than reopening Link. */
  autoOpen?: boolean;
  configured?: boolean;
}) {
  const { start, error, busy, busyLabel } = useBankConnect({ autoOpen, configured });

  // With no keys there is nothing to open, so the button is not offered at all.
  // The surrounding view explains why via SetupNotice.
  if (!configured) return null;

  return (
    <div className="inline-flex flex-col items-start gap-2">
      <Button variant={variant} onClick={start} disabled={busy}>
        {busy ? (
          <>
            <Spinner />
            {busyLabel}
          </>
        ) : (
          label
        )}
      </Button>
      {error ? (
        <p role="alert" className="max-w-xs text-[12px] leading-relaxed text-[var(--negative)]">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Shown in place of the connect action when the deployment has no Plaid keys.
 *
 * This is a setup state, not a failure: nothing has gone wrong and the user has
 * done nothing to fix. Red alert styling was reading as "your connection
 * broke", so this is a calm note instead. The variable names stay because the
 * person who sees this on a self-hosted instance is usually the one who can set
 * them — but they are phrased as a next step rather than an error dump.
 */
export function SetupNotice({ className }: { className?: string }) {
  return (
    <div
      className={
        "flex items-start gap-3 rounded-xl border border-[var(--border-strong)] " +
        "bg-[var(--warning-soft)] px-4 py-3 text-left " +
        (className ?? "")
      }
    >
      <svg
        width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="2" strokeLinecap="round"
        className="mt-0.5 shrink-0 text-[var(--warning)]"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8h.01M11 12h1v4h1" />
      </svg>
      <p className="text-[12px] leading-relaxed text-[var(--text-secondary)]">
        <span className="font-medium text-[var(--text-primary)]">
          Bank connections aren&apos;t set up yet.
        </span>{" "}
        This instance has no Plaid API keys, so there&apos;s nothing to link to. Add{" "}
        <code className="rounded bg-[var(--surface-2)] px-1 py-0.5 font-mono text-[11px]">
          PLAID_CLIENT_ID
        </code>{" "}
        and{" "}
        <code className="rounded bg-[var(--surface-2)] px-1 py-0.5 font-mono text-[11px]">
          PLAID_SECRET
        </code>{" "}
        to your environment and restart — the README has the steps.
      </p>
    </div>
  );
}

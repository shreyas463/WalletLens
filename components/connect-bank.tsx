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
 */
export function ConnectButton({
  variant = "primary",
  label = "Connect a bank",
  autoOpen = false,
}: {
  variant?: "primary" | "secondary";
  label?: string;
  /** Start the flow on mount, for the post-signup redirect that exists to put
   *  the user straight into linking. Fires once — an exit or a failure leaves
   *  the button for them to press again rather than reopening Link. */
  autoOpen?: boolean;
}) {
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

  async function start() {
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
  }

  // Kick the flow off once for the post-signup arrival. A ref rather than a
  // dependency on `start`, which is a new function every render and would
  // otherwise reopen Link on each one.
  const autoStarted = React.useRef(false);
  React.useEffect(() => {
    if (!autoOpen || autoStarted.current) return;
    autoStarted.current = true;

    // Drop the ?connect=1 marker so reloading the page doesn't reopen Link.
    // replaceState rather than router.replace: Next integrates with it and it
    // updates the URL without a navigation, so the in-flight Link flow below
    // is not disturbed.
    const url = new URL(window.location.href);
    if (url.searchParams.has("connect")) {
      url.searchParams.delete("connect");
      window.history.replaceState(null, "", url.pathname + url.search);
    }

    start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpen]);

  const busy = status !== "idle";

  return (
    <div className="inline-flex flex-col items-start gap-2">
      <Button variant={variant} onClick={start} disabled={busy}>
        {busy ? (
          <>
            <Spinner />
            {status === "importing" ? "Importing history…" : "Opening…"}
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

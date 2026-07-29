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
}: {
  variant?: "primary" | "secondary";
  label?: string;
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

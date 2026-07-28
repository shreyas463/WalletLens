"use client";

import * as React from "react";
import { ConnectBank } from "./connect-bank";
import { Button } from "./ui";
import { IconBank, IconRepeat, IconCalendar, IconTrend } from "./icons";

/** First-run state: nothing to show until an account is linked. */
export function ConnectPrompt() {
  const [open, setOpen] = React.useState(false);

  return (
    <div className="mx-auto max-w-2xl py-12 text-center">
      <span className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
        <IconBank size={26} />
      </span>
      <h2 className="text-xl font-semibold tracking-tight">Connect your first account</h2>
      <p className="mx-auto mt-2 max-w-md text-[14px] leading-relaxed text-[var(--text-secondary)]">
        WalletLens needs transaction history before it can find anything. Linking one
        account takes a second and pulls in the last nine months.
      </p>

      <div className="mt-6">
        <Button variant="primary" onClick={() => setOpen(true)}>
          Connect an account
        </Button>
      </div>

      <div className="mt-10 grid gap-3 text-left sm:grid-cols-3">
        {[
          { Icon: IconRepeat, title: "Recurring charges", body: "Every subscription and bill, found automatically." },
          { Icon: IconCalendar, title: "Upcoming payments", body: "What's leaving your account over the next 30 days." },
          { Icon: IconTrend, title: "Spending trends", body: "Month over month, broken down by category." },
        ].map(({ Icon, title, body }) => (
          <div key={title} className="rounded-xl border bg-[var(--surface-1)] p-4">
            <Icon size={18} className="mb-2 text-[var(--text-muted)]" />
            <p className="text-[13px] font-semibold">{title}</p>
            <p className="mt-1 text-[12px] leading-relaxed text-[var(--text-muted)]">{body}</p>
          </div>
        ))}
      </div>

      <ConnectBank open={open} onClose={() => setOpen(false)} />
    </div>
  );
}

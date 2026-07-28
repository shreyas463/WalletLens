import * as React from "react";
import { money } from "@/lib/format";

/**
 * A single headline figure. Per the form heuristic, one number with context
 * beats a chart of one number — so these are text, not sparkline cards.
 */
export function StatTile({
  label,
  value,
  hint,
  delta,
  tone = "neutral",
}: {
  label: string;
  value: number | string;
  hint?: string;
  /** Signed change vs the comparison period; rendered with direction. */
  delta?: { value: number; label: string; goodWhenNegative?: boolean };
  tone?: "neutral" | "positive" | "negative";
}) {
  const valueColor =
    tone === "positive" ? "text-[var(--positive)]"
    : tone === "negative" ? "text-[var(--negative)]"
    : "text-[var(--text-primary)]";

  let deltaNode: React.ReactNode = null;
  if (delta && Number.isFinite(delta.value)) {
    const up = delta.value > 0;
    const good = delta.goodWhenNegative ? !up : up;
    const flat = Math.abs(delta.value) < 0.5;
    deltaNode = (
      <span
        className={
          "inline-flex items-center gap-1 text-[12px] font-medium " +
          (flat
            ? "text-[var(--text-muted)]"
            : good
              ? "text-[var(--positive)]"
              : "text-[var(--negative)]")
        }
      >
        {!flat ? (
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {up ? <path d="M12 19V5M5 12l7-7 7 7" /> : <path d="M12 5v14M5 12l7 7 7-7" />}
          </svg>
        ) : null}
        {flat ? "About the same" : `${Math.abs(delta.value).toFixed(0)}%`}
        <span className="font-normal text-[var(--text-muted)]">{delta.label}</span>
      </span>
    );
  }

  return (
    <div className="rounded-2xl border bg-[var(--surface-1)] p-5 shadow-[var(--shadow)] transition-shadow hover:shadow-lg">
      <p className="text-[12px] font-medium uppercase tracking-[0.06em] text-[var(--text-muted)]">
        {label}
      </p>
      <p className={`figure figure-lg mt-2.5 text-[28px] leading-none ${valueColor}`}>
        {typeof value === "number" ? money(value, { cents: false }) : value}
      </p>
      <div className="mt-2 min-h-[18px]">
        {deltaNode ?? (hint ? (
          <span className="text-[12px] text-[var(--text-muted)]">{hint}</span>
        ) : null)}
      </div>
    </div>
  );
}

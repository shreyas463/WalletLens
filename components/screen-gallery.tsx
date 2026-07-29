"use client";

import * as React from "react";
import { SCREENS } from "./screens";
import { IconArrowRight } from "./icons";

/**
 * Carousel of the app's screens for the landing page.
 *
 * All screens stay mounted and the strip translates, so moving between them is
 * a compositor-only transform rather than a remount — no flash, and the browser
 * has already laid every screen out. Inactive screens are inert: hidden from
 * assistive tech and removed from the tab order, so keyboard focus cannot land
 * on something off-screen.
 */
export function ScreenGallery() {
  const [index, setIndex] = React.useState(0);
  const count = SCREENS.length;

  const go = React.useCallback(
    (next: number) => setIndex(((next % count) + count) % count),
    [count],
  );

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      go(index + 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      go(index - 1);
    }
  };

  const active = SCREENS[index];

  return (
    <div
      role="group"
      aria-roledescription="carousel"
      aria-label="WalletLens screens"
      onKeyDown={onKeyDown}
      className="relative"
    >
      {/* Tabs double as the labels for each screen. */}
      <div className="mb-5 flex flex-wrap items-center justify-center gap-1.5">
        {SCREENS.map((s, i) => (
          <button
            key={s.id}
            type="button"
            onClick={() => go(i)}
            aria-current={i === index ? "true" : undefined}
            className={`rounded-full px-3 py-1.5 text-[12px] font-medium transition-colors ${
              i === index
                ? "bg-[var(--accent)] text-[var(--on-accent)]"
                : "border bg-[var(--surface-1)]/60 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            {s.name}
          </button>
        ))}
      </div>

      <div className="relative">
        {/* Soft halo so the frame reads as lit rather than pasted on. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-x-8 -top-6 bottom-8 rounded-[2rem] bg-[var(--accent)] opacity-[0.07] blur-3xl"
        />

        <div className="relative overflow-hidden rounded-xl sm:rounded-2xl">
          <div
            className="flex transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
            style={{ transform: `translateX(-${index * 100}%)` }}
          >
            {SCREENS.map((s, i) => {
              const hidden = i !== index;
              return (
                <div
                  key={s.id}
                  // flex so the frame inside stretches to the panel's height —
                  // every panel is already the height of the tallest screen.
                  className="flex w-full shrink-0"
                  aria-hidden={hidden}
                  // `inert` keeps focus and assistive tech out of off-screen
                  // panels; React 19 accepts it as a real boolean attribute.
                  inert={hidden}
                >
                  <s.Screen />
                </div>
              );
            })}
          </div>
        </div>

        <NavButton side="left" onClick={() => go(index - 1)} label="Previous screen" />
        <NavButton side="right" onClick={() => go(index + 1)} label="Next screen" />
      </div>

      {/* aria-live so changing screens is announced; the screens themselves are
          decorative, so this caption is the accessible description. */}
      <p
        aria-live="polite"
        className="mx-auto mt-5 max-w-md text-center text-[13px] leading-relaxed text-[var(--text-secondary)]"
      >
        <span className="font-medium text-[var(--text-primary)]">{active.name}</span> —{" "}
        {active.caption}
      </p>

      <div className="mt-4 flex items-center justify-center gap-1.5">
        {SCREENS.map((s, i) => (
          <button
            key={s.id}
            type="button"
            onClick={() => go(i)}
            aria-label={`Show ${s.name}`}
            aria-current={i === index ? "true" : undefined}
            className={`h-1.5 rounded-full transition-all ${
              i === index
                ? "w-5 bg-[var(--accent)]"
                : "w-1.5 bg-[var(--border-strong)] hover:bg-[var(--text-muted)]"
            }`}
          />
        ))}
      </div>
    </div>
  );
}

function NavButton({
  side,
  onClick,
  label,
}: {
  side: "left" | "right";
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={`absolute top-1/2 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--surface-1)] text-[var(--text-secondary)] shadow-[var(--shadow)] transition-colors hover:text-[var(--text-primary)] sm:flex ${
        side === "left" ? "-left-4 lg:-left-5" : "-right-4 lg:-right-5"
      }`}
    >
      <span className={side === "left" ? "rotate-180" : undefined}>
        <IconArrowRight size={16} />
      </span>
    </button>
  );
}

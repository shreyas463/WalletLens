"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { cx, Button, Badge } from "./ui";
import { ThemeToggle } from "./theme-toggle";
import {
  IconHome, IconList, IconRepeat, IconCalendar, IconBank,
  IconBell, IconLogout, IconRefresh, IconWallet, IconCheck,
} from "./icons";
import { formatDayFull } from "@/lib/format";

const NAV = [
  { href: "/dashboard", label: "Dashboard", Icon: IconHome },
  { href: "/transactions", label: "Transactions", Icon: IconList },
  { href: "/subscriptions", label: "Subscriptions", Icon: IconRepeat },
  { href: "/upcoming", label: "Upcoming", Icon: IconCalendar },
  { href: "/accounts", label: "Accounts", Icon: IconBank },
];

export type Notification = {
  id: number;
  type: string;
  title: string;
  body: string;
  read: boolean;
  created_at: string;
};

export function Shell({
  user,
  unread,
  children,
}: {
  user: { name: string; email: string };
  unread: number;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [panelOpen, setPanelOpen] = React.useState(false);
  const [syncing, setSyncing] = React.useState(false);

  const current = NAV.find((n) => pathname.startsWith(n.href));

  React.useEffect(() => setMobileOpen(false), [pathname]);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/");
    router.refresh();
  }

  async function resync() {
    setSyncing(true);
    try {
      await fetch("/api/sync", { method: "POST" });
      router.refresh();
    } finally {
      setSyncing(false);
    }
  }

  const sidebar = (
    <div className="flex h-full flex-col">
      <Link href="/dashboard" className="flex items-center gap-2.5 px-5 py-5">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent)] text-[var(--on-accent)]">
          <IconWallet size={18} />
        </span>
        <span className="text-[15px] font-semibold tracking-tight">WalletLens</span>
      </Link>

      <nav className="flex-1 space-y-0.5 px-3">
        {NAV.map(({ href, label, Icon }) => {
          const active = pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cx(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                active
                  ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)]",
              )}
            >
              <Icon size={17} />
              {label}
            </Link>
          );
        })}
      </nav>

      <div className="border-t p-3">
        <div className="flex items-center gap-3 rounded-lg px-2 py-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--surface-2)] text-[12px] font-semibold text-[var(--text-secondary)]">
            {user.name.slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-medium">{user.name}</p>
            <p className="truncate text-[11px] text-[var(--text-muted)]">{user.email}</p>
          </div>
          <button
            onClick={logout}
            aria-label="Sign out"
            title="Sign out"
            className="rounded-lg p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)]"
          >
            <IconLogout size={16} />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen">
      {/* Frosted rather than solid: the brand gradient reads through the chrome,
          which is what makes the app feel of a piece with the landing page. */}
      <aside className="hidden w-60 shrink-0 border-r bg-[var(--surface-1)]/75 backdrop-blur-xl lg:block">
        <div className="sticky top-0 h-screen">{sidebar}</div>
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/45" onClick={() => setMobileOpen(false)} />
          <aside className="absolute left-0 top-0 h-full w-64 border-r bg-[var(--surface-1)]">
            {/* Solid on mobile — it overlays content, so it must be opaque. */}
            {sidebar}
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b bg-[var(--surface-1)]/70 px-4 backdrop-blur-xl sm:px-6">
          <button
            onClick={() => setMobileOpen(true)}
            aria-label="Open menu"
            className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--surface-2)] sm:hidden"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>

          <h1 className="text-[15px] font-semibold tracking-tight">
            {current?.label ?? "WalletLens"}
          </h1>

          <div className="ml-auto flex items-center gap-1">
            <Button size="sm" variant="ghost" onClick={resync} loading={syncing} title="Re-scan transactions">
              {!syncing ? <IconRefresh size={16} /> : null}
              <span className="hidden sm:inline">Re-scan</span>
            </Button>

            <div className="relative">
              <button
                onClick={() => setPanelOpen((v) => !v)}
                aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
                className="relative flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)]"
              >
                <IconBell size={17} />
                {unread > 0 ? (
                  <span className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--negative)] px-1 text-[10px] font-semibold text-[var(--on-negative)]">
                    {unread > 9 ? "9+" : unread}
                  </span>
                ) : null}
              </button>
              {panelOpen ? (
                <NotificationPanel onClose={() => setPanelOpen(false)} />
              ) : null}
            </div>

            <ThemeToggle />
          </div>
        </header>

        {/* pb-24 on small screens clears the fixed tab bar below. */}
        <main className="flex-1 px-4 pb-24 pt-6 sm:px-6 lg:px-8 lg:pb-6">{children}</main>
      </div>

      <BottomTabs pathname={pathname} />
    </div>
  );
}

/**
 * Mobile bottom navigation. On a phone the primary sections should be one thumb
 * tap away rather than behind a hamburger, so the drawer becomes secondary and
 * this carries the main routes.
 */
function BottomTabs({ pathname }: { pathname: string }) {
  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-30 border-t bg-[var(--surface-1)]/90 backdrop-blur-xl lg:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="flex">
        {NAV.map(({ href, label, Icon }) => {
          const active = pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cx(
                "flex flex-1 flex-col items-center gap-1 py-2.5 text-[10px] font-medium transition-colors",
                active ? "text-[var(--accent-ink)]" : "text-[var(--text-muted)]",
              )}
            >
              <Icon size={20} />
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

function NotificationPanel({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [items, setItems] = React.useState<Notification[] | null>(null);
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    fetch("/api/notifications")
      .then((r) => r.json())
      .then((d) => setItems(d.notifications ?? []))
      .catch(() => setItems([]));
  }, []);

  React.useEffect(() => {
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [onClose]);

  async function markAll() {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    setItems((prev) => prev?.map((n) => ({ ...n, read: true })) ?? null);
    router.refresh();
  }

  const tone = (t: string) =>
    t === "unusual_transaction" ? "negative"
    : t === "payday" ? "positive"
    : t === "upcoming_payment" ? "warning"
    : "accent";

  const label = (t: string) =>
    t === "unusual_transaction" ? "Unusual"
    : t === "payday" ? "Payday"
    : t === "upcoming_payment" ? "Upcoming"
    : "New";

  return (
    <div
      ref={ref}
      className="rise absolute right-0 top-11 z-50 w-[22rem] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border bg-[var(--surface-1)] shadow-[var(--shadow)]"
    >
      <div className="flex items-center justify-between border-b px-4 py-3">
        <p className="text-[13px] font-semibold">Notifications</p>
        <button
          onClick={markAll}
          className="flex items-center gap-1 text-[12px] text-[var(--accent)] hover:underline"
        >
          <IconCheck size={13} /> Mark all read
        </button>
      </div>

      <div className="max-h-[24rem] overflow-y-auto scrollbar-slim">
        {items === null ? (
          <p className="px-4 py-8 text-center text-[13px] text-[var(--text-muted)]">Loading…</p>
        ) : items.length === 0 ? (
          <p className="px-4 py-8 text-center text-[13px] text-[var(--text-muted)]">
            Nothing to report — you&apos;re all caught up.
          </p>
        ) : (
          items.map((n) => (
            <div
              key={n.id}
              className={cx(
                "border-b px-4 py-3 last:border-b-0",
                !n.read && "bg-[var(--surface-2)]/60",
              )}
            >
              <div className="mb-1 flex items-center gap-2">
                <Badge tone={tone(n.type) as never}>{label(n.type)}</Badge>
                <span className="text-[11px] text-[var(--text-muted)]">
                  {formatDayFull(n.created_at)}
                </span>
              </div>
              <p className="text-[13px] font-medium leading-snug">{n.title}</p>
              <p className="mt-0.5 text-[12px] leading-relaxed text-[var(--text-secondary)]">
                {n.body}
              </p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

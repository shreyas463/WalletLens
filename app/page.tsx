import { redirect } from "next/navigation";
import Link from "next/link";
import { getSessionUser } from "@/lib/auth";
import { DemoButton } from "@/components/demo-button";
import { ThemeToggle } from "@/components/theme-toggle";
import { IconWallet, IconRepeat, IconCalendar, IconTrend } from "@/components/icons";

export default async function Home() {
  if (await getSessionUser()) redirect("/dashboard");

  return (
    <div className="page-gradient min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
        <span className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent)] text-[var(--on-accent)]">
            <IconWallet size={18} />
          </span>
          <span className="text-[15px] font-semibold tracking-tight">WalletLens</span>
        </span>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Link
            href="/login"
            className="rounded-lg px-3 py-2 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            Sign in
          </Link>
          <Link
            href="/register"
            className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-hover)]"
          >
            Get started
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6">
        <section className="rise py-16 text-center sm:py-24">
          {/* Token-based translucency, not a `dark:` variant — Tailwind's dark
              variant follows the OS, which would ignore the in-app theme toggle. */}
          <p className="mb-4 inline-flex items-center gap-2 rounded-full border bg-[var(--surface-1)]/60 px-3 py-1 text-[12px] font-medium text-[var(--text-secondary)] backdrop-blur-sm">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--positive)]" />
            A free alternative to Rocket Money
          </p>
          <h1 className="mx-auto max-w-3xl text-4xl font-semibold leading-[1.1] tracking-tight sm:text-6xl">
            See where your money
            <span className="text-[var(--accent)]"> actually </span>
            goes
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-[var(--text-secondary)]">
            Connect your accounts and WalletLens finds the recurring charges you forgot about,
            tells you what&apos;s leaving your account next, and learns when you get paid.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <DemoButton />
            <Link
              href="/register"
              className="rounded-lg border bg-[var(--surface-1)]/70 px-5 py-3 text-sm font-medium backdrop-blur-md transition-colors hover:bg-[var(--surface-1)]"
            >
              Create an account
            </Link>
          </div>
          <p className="mt-4 text-[12px] text-[var(--text-muted)]">
            The demo loads a sample account with nine months of history. No signup, no real bank.
          </p>
        </section>

        <section className="grid gap-4 pb-20 sm:grid-cols-3">
          {[
            {
              Icon: IconRepeat,
              title: "Subscriptions you forgot",
              body: "Finds repeating charges by their rhythm, not a merchant list — so it catches your gym and your landlord too.",
            },
            {
              Icon: IconCalendar,
              title: "What's coming out next",
              body: "A 30-day forward view of every bill, subscription, and paycheck, so nothing lands as a surprise.",
            },
            {
              Icon: IconTrend,
              title: "Spending that makes sense",
              body: "Month-over-month totals and category breakdowns, with categories you can correct in one click.",
            },
          ].map(({ Icon, title, body }) => (
            <div key={title} className="rounded-2xl border bg-[var(--surface-1)]/70 p-6 shadow-[var(--shadow)] backdrop-blur-md">
              <span className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                <Icon size={19} />
              </span>
              <h3 className="text-[15px] font-semibold">{title}</h3>
              <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                {body}
              </p>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}

import { redirect } from "next/navigation";
import Link from "next/link";
import { getSessionUser } from "@/lib/auth";
import { DemoButton } from "@/components/demo-button";
import { ThemeToggle } from "@/components/theme-toggle";
import { ProductPreview } from "@/components/product-preview";
import { IconWallet, IconRepeat, IconCalendar, IconTrend, IconBank } from "@/components/icons";

const FEATURES = [
  {
    Icon: IconRepeat,
    title: "Subscriptions you forgot",
    body: "Finds repeating charges by their rhythm rather than matching a merchant list, so it catches your gym and your landlord as readily as Netflix.",
  },
  {
    Icon: IconCalendar,
    title: "What's coming out next",
    body: "A 30-day forward view of every bill, subscription, and paycheck, projected across the whole window so nothing lands as a surprise.",
  },
  {
    Icon: IconTrend,
    title: "Spending that makes sense",
    body: "Month-over-month totals and category breakdowns, with a category you can correct in one click and apply to every charge from that merchant.",
  },
];

const STEPS = [
  {
    n: "01",
    title: "Connect an account",
    body: "Link a bank or card. WalletLens pulls the last nine months of history so detection has something to work with immediately.",
  },
  {
    n: "02",
    title: "It finds the pattern",
    body: "Charges are grouped by merchant and scored on how regular their spacing and amounts are. Anything that repeats surfaces on its own.",
  },
  {
    n: "03",
    title: "See what's ahead",
    body: "Recurring charges become a forward calendar, and repeating deposits become your payday, so you know what lands before it does.",
  },
];

export default async function Home() {
  if (await getSessionUser()) redirect("/dashboard");

  return (
    <div className="page-gradient min-h-screen">
      <header className="sticky top-0 z-40 border-b border-transparent backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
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
              className="rounded-lg px-3 py-2 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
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
        </div>
      </header>

      <main>
        {/* Hero and preview share one section so the product is visible in the
            first screen. A centred hero alone left most of a laptop viewport
            empty and pushed every piece of evidence below the fold. */}
        <section className="mx-auto max-w-6xl px-6 pb-8 pt-14 sm:pt-20">
          <div className="rise text-center">
            <p className="mb-5 inline-flex items-center gap-2 rounded-full border bg-[var(--surface-1)]/60 px-3 py-1 text-[12px] font-medium text-[var(--text-secondary)] backdrop-blur-sm">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--positive)]" />
              A free alternative to Rocket Money
            </p>
            <h1 className="mx-auto max-w-3xl text-[2.5rem] font-semibold leading-[1.05] tracking-[-0.03em] sm:text-6xl">
              See where your money
              <span className="text-[var(--accent-ink)]"> actually </span>
              goes
            </h1>
            <p className="mx-auto mt-5 max-w-xl text-[15px] leading-relaxed text-[var(--text-secondary)] sm:text-base">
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
          </div>

          <div className="relative mt-14 sm:mt-16">
            {/* Soft halo behind the frame so it reads as lit rather than pasted on. */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-x-8 -top-6 bottom-8 rounded-[2rem] bg-[var(--accent)] opacity-[0.07] blur-3xl"
            />
            <div className="relative">
              <ProductPreview />
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-6 py-16 sm:py-20">
          <div className="grid gap-4 sm:grid-cols-3">
            {FEATURES.map(({ Icon, title, body }) => (
              <div
                key={title}
                className="rounded-2xl border bg-[var(--surface-1)]/70 p-6 shadow-[var(--shadow)] backdrop-blur-md transition-shadow hover:shadow-lg"
              >
                <span className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-ink)]">
                  <Icon size={19} />
                </span>
                <h3 className="text-[15px] font-semibold tracking-[-0.011em]">{title}</h3>
                <p className="mt-2 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                  {body}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* No backdrop-blur here. On a full-bleed section sitting over the
            fixed-attachment page gradient, Chromium composites the blurred
            layer opaquely OVER its own children and the whole section renders
            empty. The nested translucent cards are small enough to be safe;
            a full-width band is not. A blur adds nothing over a gradient
            anyway — it is already smooth. */}
        <section className="border-y bg-[var(--surface-1)]/40">
          <div className="mx-auto max-w-6xl px-6 py-16 sm:py-20">
            <h2 className="text-center text-2xl font-semibold tracking-[-0.02em] sm:text-3xl">
              How it works
            </h2>
            <p className="mx-auto mt-3 max-w-lg text-center text-[14px] leading-relaxed text-[var(--text-secondary)]">
              No budgets to set up and no rules to write. Detection runs on the history you already
              have.
            </p>
            <ol className="mt-12 grid gap-8 sm:grid-cols-3 sm:gap-6">
              {STEPS.map(({ n, title, body }) => (
                <li key={n}>
                  <span className="figure text-[13px] text-[var(--accent-ink)]">{n}</span>
                  <h3 className="mt-2 text-[15px] font-semibold tracking-[-0.011em]">{title}</h3>
                  <p className="mt-2 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                    {body}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-6 py-16 sm:py-24">
          <div className="rounded-3xl border bg-[var(--surface-1)]/70 px-6 py-14 text-center shadow-[var(--shadow)] backdrop-blur-md sm:px-12">
            <h2 className="mx-auto max-w-2xl text-2xl font-semibold tracking-[-0.02em] sm:text-4xl">
              Find the charges you stopped noticing
            </h2>
            <p className="mx-auto mt-4 max-w-lg text-[14px] leading-relaxed text-[var(--text-secondary)] sm:text-[15px]">
              Try it on sample data first. The demo is a full account with nine months of history
              and takes one click.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <DemoButton />
              <Link
                href="/register"
                className="rounded-lg border bg-[var(--surface-1)] px-5 py-3 text-sm font-medium transition-colors hover:bg-[var(--surface-2)]"
              >
                Create an account
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 py-8 sm:flex-row">
          <span className="flex items-center gap-2 text-[13px] text-[var(--text-secondary)]">
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[var(--accent)] text-[var(--on-accent)]">
              <IconWallet size={13} />
            </span>
            WalletLens
          </span>
          <p className="flex items-center gap-1.5 text-[12px] text-[var(--text-muted)]">
            <IconBank size={13} />
            Sample data only — no real bank connection.
          </p>
          <a
            href="https://github.com/shreyas463/WalletLens"
            className="text-[12px] text-[var(--text-secondary)] underline-offset-4 transition-colors hover:text-[var(--text-primary)] hover:underline"
          >
            Source on GitHub
          </a>
        </div>
      </footer>
    </div>
  );
}

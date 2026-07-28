"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, Input, Label } from "./ui";
import { IconWallet } from "./icons";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const isRegister = mode === "register";
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const form = new FormData(e.currentTarget);
    const payload = isRegister
      ? {
          name: String(form.get("name") ?? ""),
          email: String(form.get("email") ?? ""),
          password: String(form.get("password") ?? ""),
        }
      : {
          email: String(form.get("email") ?? ""),
          password: String(form.get("password") ?? ""),
        };

    try {
      const res = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Something went wrong");

      // New accounts have nothing to show yet — send them straight to linking.
      router.push(isRegister ? "/accounts?connect=1" : "/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      setLoading(false);
    }
  }

  return (
    <div className="page-gradient flex min-h-screen w-full flex-col justify-center px-6 py-12 [&>*]:mx-auto [&>*]:w-full [&>*]:max-w-sm">
      <Link href="/" className="mb-8 flex items-center gap-2.5 self-start">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent)] text-[var(--on-accent)]">
          <IconWallet size={18} />
        </span>
        <span className="text-[15px] font-semibold tracking-tight">WalletLens</span>
      </Link>

      <h1 className="text-2xl font-semibold tracking-tight">
        {isRegister ? "Create your account" : "Welcome back"}
      </h1>
      <p className="mt-1.5 text-[13px] text-[var(--text-secondary)]">
        {isRegister
          ? "Link an account next and we'll start finding your recurring charges."
          : "Sign in to pick up where you left off."}
      </p>

      <form onSubmit={submit} className="mt-8 space-y-4">
        {isRegister ? (
          <div>
            <Label htmlFor="name">Name</Label>
            <Input id="name" name="name" required autoComplete="name" placeholder="Alex Rivera" />
          </div>
        ) : null}

        <div>
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="email"
            placeholder="you@example.com"
          />
        </div>

        <div>
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            name="password"
            type="password"
            required
            minLength={isRegister ? 8 : undefined}
            autoComplete={isRegister ? "new-password" : "current-password"}
            placeholder={isRegister ? "At least 8 characters" : "••••••••"}
          />
        </div>

        {error ? (
          <p
            role="alert"
            className="rounded-lg bg-[var(--negative-soft)] px-3 py-2 text-[13px] text-[var(--negative)]"
          >
            {error}
          </p>
        ) : null}

        <Button type="submit" variant="primary" loading={loading} className="w-full">
          {isRegister ? "Create account" : "Sign in"}
        </Button>
      </form>

      <p className="mt-6 text-center text-[13px] text-[var(--text-secondary)]">
        {isRegister ? "Already have an account? " : "New to WalletLens? "}
        <Link
          href={isRegister ? "/login" : "/register"}
          className="font-medium text-[var(--accent)] hover:underline"
        >
          {isRegister ? "Sign in" : "Create one"}
        </Link>
      </p>
    </div>
  );
}

"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Spinner } from "./ui";
import { IconArrowRight } from "./icons";

export function DemoButton() {
  const router = useRouter();
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function start() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/demo", { method: "POST" });
      if (!res.ok) throw new Error((await res.json()).error ?? "Could not start the demo");
      router.push("/dashboard");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start the demo");
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col items-center">
      <button
        onClick={start}
        disabled={loading}
        className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-5 py-3 text-sm font-medium text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60"
      >
        {loading ? <Spinner /> : null}
        {loading ? "Building your sample data…" : "Try the live demo"}
        {!loading ? <IconArrowRight size={16} /> : null}
      </button>
      {error ? <p className="mt-2 text-[12px] text-[var(--negative)]">{error}</p> : null}
    </div>
  );
}

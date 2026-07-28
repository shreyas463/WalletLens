import { defineConfig } from "vitest/config";

export default defineConfig({
  // Vite resolves the tsconfig `@/*` alias natively; no plugin needed.
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // The pure suites are instant. The integration suite talks to Postgres and
    // skips itself when the database is unreachable, so `npm test` stays green
    // on a machine without one.
    testTimeout: 20_000,
  },
});

import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { UnauthorizedError } from "./auth";

export function ok<T>(data: T, init?: number) {
  return NextResponse.json(data, { status: init ?? 200 });
}

export function fail(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

/** Wraps a route handler so auth failures and thrown errors become clean JSON. */
export function route<Args extends unknown[]>(
  handler: (...args: Args) => Promise<Response>,
) {
  return async (...args: Args): Promise<Response> => {
    try {
      return await handler(...args);
    } catch (e) {
      if (e instanceof UnauthorizedError) return fail("Not signed in", 401);

      // Never echo the raw error to the client. A pg error message carries table
      // and column names, constraint names, and sometimes the offending value —
      // a free schema dump for anyone who can trigger a 500. The detail goes to
      // the server log; the caller gets a correlation id to quote in a report.
      const ref = randomUUID().slice(0, 8);
      console.error(`[api] ${ref}`, e);
      return NextResponse.json(
        { error: "Something went wrong on our end.", ref },
        { status: 500 },
      );
    }
  };
}

import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { queryOne } from "./db";

const SESSION_COOKIE = "wl_session";
const MAX_AGE = 60 * 60 * 24 * 7; // 7 days

const DEV_SECRET = "walletlens-dev-secret-change-me-in-production";

/**
 * The signing key for session tokens.
 *
 * The development fallback is a constant published in this repository, so
 * anyone could mint a valid session for any user id with it. Falling back to it
 * in production would be a full authentication bypass, so that case throws
 * instead — a server that refuses to boot is far better than one that silently
 * accepts forged sessions.
 */
function secret() {
  const configured = process.env.AUTH_SECRET;

  if (!configured) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "AUTH_SECRET is not set. Refusing to sign sessions with the public development key. " +
          "Set AUTH_SECRET to a long random string (e.g. `openssl rand -base64 32`).",
      );
    }
    return new TextEncoder().encode(DEV_SECRET);
  }

  if (process.env.NODE_ENV === "production" && configured.length < 32) {
    throw new Error("AUTH_SECRET must be at least 32 characters in production.");
  }

  return new TextEncoder().encode(configured);
}

export type SessionUser = { id: number; email: string; name: string };

export function hashPassword(plain: string) {
  return bcrypt.hash(plain, 10);
}

export function verifyPassword(plain: string, hash: string) {
  return bcrypt.compare(plain, hash);
}

export async function createSession(userId: number) {
  const token = await new SignJWT({ sub: String(userId) })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(secret());

  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function destroySession() {
  (await cookies()).delete(SESSION_COOKIE);
}

/** Returns the signed-in user, or null. Never throws on a bad/expired token. */
export async function getSessionUser(): Promise<SessionUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    const id = Number(payload.sub);
    if (!Number.isFinite(id)) return null;
    return await queryOne<SessionUser>(
      "SELECT id, email, name FROM users WHERE id = $1",
      [id],
    );
  } catch {
    return null;
  }
}

/** For API routes: returns the user or throws a 401-shaped error. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError();
  return user;
}

export class UnauthorizedError extends Error {
  constructor() {
    super("Not signed in");
    this.name = "UnauthorizedError";
  }
}

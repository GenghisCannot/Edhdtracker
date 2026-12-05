import crypto from "node:crypto";
import { cookies } from "next/headers";
import { dbExecute, dbQueryOne } from "./db";
import type { UserProfile } from "./types";

export const SESSION_COOKIE_NAME = "edh_tracker_session";
const SESSION_TTL_DAYS = 30;

interface UserRow {
  id: string;
  email: string | null;
  display_name: string;
  password_hash: string | null;
  is_guest: number;
  created_at: string;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export async function createSession(userId: string): Promise<string> {
  const token = crypto.randomBytes(32).toString("hex");
  const now = new Date();
  const expiresAt = new Date(
    now.getTime() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000
  );
  await dbExecute(
    `INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES ($1, $2, $3, $4)`,
    [token, userId, expiresAt.toISOString(), now.toISOString()]
  );

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });

  return token;
}

export async function clearSession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (token) {
    await dbExecute(`DELETE FROM sessions WHERE token = $1`, [token]);
  }
  cookieStore.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export async function getCurrentUser(): Promise<UserProfile | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const row = await dbQueryOne<UserRow & { expires_at: string }>(
    `SELECT u.id, u.email, u.display_name, u.password_hash, u.is_guest, u.created_at, s.expires_at
     FROM sessions s
     INNER JOIN users u ON u.id = s.user_id
     WHERE s.token = $1`,
    [token]
  );

  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await dbExecute(`DELETE FROM sessions WHERE token = $1`, [token]);
    return null;
  }

  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    isGuest: Boolean(row.is_guest),
    createdAt: row.created_at,
  };
}

export async function createGuestUser(): Promise<UserProfile> {
  const id = crypto.randomUUID();
  const shortTag = id.slice(0, 5).toUpperCase();
  const displayName = `Guest Planeswalker #${shortTag}`;
  const now = new Date().toISOString();

  await dbExecute(
    `INSERT INTO users (id, email, display_name, password_hash, is_guest, created_at)
     VALUES ($1, NULL, $2, NULL, 1, $3)`,
    [id, displayName, now]
  );
  await createSession(id);

  return {
    id,
    email: null,
    displayName,
    isGuest: true,
    createdAt: now,
  };
}

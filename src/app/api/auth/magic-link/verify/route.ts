import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { createSession, getCurrentUser } from "@/lib/auth";
import { dbExecute, dbQueryOne } from "@/lib/db";

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const token = url.searchParams.get("token")?.trim();
    if (!token) {
      return NextResponse.redirect(new URL("/?authError=missing_token", req.url));
    }

    const link = await dbQueryOne<{
      token: string;
      email: string;
      display_name: string | null;
      expires_at: string;
      used: number;
    }>(`SELECT * FROM magic_links WHERE token = $1`, [token]);

    if (!link || link.used || new Date(link.expires_at).getTime() < Date.now()) {
      return NextResponse.redirect(new URL("/?authError=invalid_magic_link", req.url));
    }

    await dbExecute(`UPDATE magic_links SET used = 1 WHERE token = $1`, [token]);

    let user = await dbQueryOne<{ id: string }>(
      `SELECT id FROM users WHERE LOWER(email) = $1`,
      [link.email.toLowerCase()]
    );

    if (!user) {
      // Check if currently a guest; if so, claim guest account!
      const current = await getCurrentUser();
      if (current && current.isGuest) {
        await dbExecute(
          `UPDATE users SET email = $1, display_name = $2, is_guest = 0 WHERE id = $3`,
          [
            link.email.toLowerCase(),
            link.display_name || link.email.split("@")[0],
            current.id,
          ]
        );
        user = { id: current.id };
      } else {
        const id = crypto.randomUUID();
        const now = new Date().toISOString();
        await dbExecute(
          `INSERT INTO users (id, email, display_name, password_hash, is_guest, created_at)
           VALUES ($1, $2, $3, NULL, 0, $4)`,
          [
            id,
            link.email.toLowerCase(),
            link.display_name || link.email.split("@")[0],
            now,
          ]
        );
        user = { id };
      }
    }

    await createSession(user.id);
    return NextResponse.redirect(new URL("/", req.url));
  } catch (err) {
    console.error("GET /api/auth/magic-link/verify error:", err);
    return NextResponse.redirect(new URL("/?authError=verify_failed", req.url));
  }
}

import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { createSession, getCurrentUser, hashPassword } from "@/lib/auth";
import { dbExecute, dbQueryOne } from "@/lib/db";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      email?: string;
      password?: string;
      displayName?: string;
    };

    const email = body.email?.trim().toLowerCase() ?? "";
    const password = body.password ?? "";
    const displayName = body.displayName?.trim() || email.split("@")[0] || "Planeswalker";

    if (!email || !email.includes("@")) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }
    if (password.length < 6) {
      return NextResponse.json(
        { error: "Password must be at least 6 characters." },
        { status: 400 }
      );
    }

    const existingEmail = await dbQueryOne<{ id: string }>(
      `SELECT id FROM users WHERE LOWER(email) = $1`,
      [email]
    );
    if (existingEmail) {
      return NextResponse.json(
        { error: "An account with this email already exists. Please sign in." },
        { status: 409 }
      );
    }

    const passwordHash = hashPassword(password);
    const currentUser = await getCurrentUser();

    // If user is currently in Guest Demo mode, upgrade their guest account so they keep all their decks!
    if (currentUser && currentUser.isGuest) {
      await dbExecute(
        `UPDATE users SET email = $1, display_name = $2, password_hash = $3, is_guest = 0 WHERE id = $4`,
        [email, displayName, passwordHash, currentUser.id]
      );
      return NextResponse.json({
        user: {
          ...currentUser,
          email,
          displayName,
          isGuest: false,
        },
        upgradedFromGuest: true,
      });
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    await dbExecute(
      `INSERT INTO users (id, email, display_name, password_hash, is_guest, created_at)
       VALUES ($1, $2, $3, $4, 0, $5)`,
      [id, email, displayName, passwordHash, now]
    );
    await createSession(id);

    return NextResponse.json(
      {
        user: {
          id,
          email,
          displayName,
          isGuest: false,
          createdAt: now,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/auth/register error:", err);
    return NextResponse.json(
      { error: "Failed to create account" },
      { status: 500 }
    );
  }
}

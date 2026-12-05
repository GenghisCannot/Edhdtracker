import { NextResponse } from "next/server";
import { createSession, verifyPassword } from "@/lib/auth";
import { dbQueryOne } from "@/lib/db";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      email?: string;
      password?: string;
    };

    const email = body.email?.trim().toLowerCase() ?? "";
    const password = body.password ?? "";

    if (!email || !password) {
      return NextResponse.json(
        { error: "Email and password are required." },
        { status: 400 }
      );
    }

    const row = await dbQueryOne<{
      id: string;
      email: string;
      display_name: string;
      password_hash: string | null;
      is_guest: number;
      created_at: string;
    }>(`SELECT * FROM users WHERE LOWER(email) = $1`, [email]);

    if (!row || !row.password_hash || !verifyPassword(password, row.password_hash)) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    await createSession(row.id);

    return NextResponse.json({
      user: {
        id: row.id,
        email: row.email,
        displayName: row.display_name,
        isGuest: Boolean(row.is_guest),
        createdAt: row.created_at,
      },
    });
  } catch (err) {
    console.error("POST /api/auth/login error:", err);
    return NextResponse.json(
      { error: "Failed to sign in" },
      { status: 500 }
    );
  }
}

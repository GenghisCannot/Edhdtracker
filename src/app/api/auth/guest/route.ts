import { NextResponse } from "next/server";
import { createGuestUser, getCurrentUser } from "@/lib/auth";

export async function POST() {
  try {
    const existing = await getCurrentUser();
    if (existing) {
      return NextResponse.json({ user: existing });
    }
    const user = await createGuestUser();
    return NextResponse.json({ user }, { status: 201 });
  } catch (err) {
    console.error("POST /api/auth/guest error:", err);
    return NextResponse.json(
      { error: "Failed to create guest session" },
      { status: 500 }
    );
  }
}

import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDbEngine } from "@/lib/db";

export async function GET() {
  try {
    const user = await getCurrentUser();
    return NextResponse.json({ user, dbEngine: getDbEngine() });
  } catch (err) {
    console.error("GET /api/auth/me error:", err);
    return NextResponse.json(
      { error: "Failed to load session" },
      { status: 500 }
    );
  }
}

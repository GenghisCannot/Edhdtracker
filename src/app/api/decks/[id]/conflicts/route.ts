import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { analyzeDeckConflicts } from "@/lib/deck-service";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_req: Request, context: RouteContext) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { id } = await context.params;
    const analysis = await analyzeDeckConflicts(id, user.id);
    if (!analysis) {
      return NextResponse.json({ error: "Deck not found" }, { status: 404 });
    }
    return NextResponse.json(analysis);
  } catch (err) {
    console.error("GET /api/decks/[id]/conflicts error:", err);
    return NextResponse.json(
      { error: "Failed to analyze deck conflicts" },
      { status: 500 }
    );
  }
}

import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { dbExecute } from "@/lib/db";
import {
  appendAuditLog,
  getDeckAuditLogs,
  getDeckByIdForUser,
  getDeckTransferTasks,
} from "@/lib/deck-service";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(req: Request, context: RouteContext) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { id } = await context.params;
    const deck = await getDeckByIdForUser(id, user.id);
    if (!deck) {
      return NextResponse.json({ error: "Deck not found" }, { status: 404 });
    }

    const body = (await req.json().catch(() => ({}))) as {
      action?: "complete" | "cancel";
    };
    const action = body.action === "cancel" ? "cancel" : "complete";
    const tasks = await getDeckTransferTasks(id, user.id);
    const now = new Date().toISOString();

    if (action === "cancel") {
      await dbExecute(
        `DELETE FROM transfer_tasks WHERE destination_deck_id = $1 AND user_id = $2`,
        [id, user.id]
      );
      await dbExecute(
        `UPDATE decks SET status = 'INACTIVE', updated_at = $1 WHERE id = $2 AND user_id = $3`,
        [now, id, user.id]
      );
      await appendAuditLog({
        userId: user.id,
        deckId: id,
        actionType: "DEACTIVATE",
        message: `Cancelled remaining transfer plan for "${deck.name}"`,
      });
    } else {
      const incomplete = tasks.filter((t) => !t.completed);
      if (incomplete.length > 0) {
        return NextResponse.json(
          {
            error: `Please check off all ${incomplete.length} remaining physical transfer task(s) first.`,
          },
          { status: 400 }
        );
      }

      await dbExecute(
        `DELETE FROM transfer_tasks WHERE destination_deck_id = $1 AND user_id = $2`,
        [id, user.id]
      );
      await dbExecute(
        `UPDATE decks SET status = 'ACTIVE', updated_at = $1 WHERE id = $2 AND user_id = $3`,
        [now, id, user.id]
      );
      await appendAuditLog({
        userId: user.id,
        deckId: id,
        actionType: "ACTIVATE",
        message: `Completed all ${tasks.length} physical transfers — "${deck.name}" is now ACTIVE!`,
      });
    }

    const [updatedDeck, auditLogs] = await Promise.all([
      getDeckByIdForUser(id, user.id),
      getDeckAuditLogs(id, 100),
    ]);

    return NextResponse.json({
      deck: updatedDeck,
      transferTasks: [],
      auditLogs,
    });
  } catch (err) {
    console.error("POST /api/decks/[id]/transfers/complete error:", err);
    return NextResponse.json(
      { error: "Failed to finalize transfer plan" },
      { status: 500 }
    );
  }
}

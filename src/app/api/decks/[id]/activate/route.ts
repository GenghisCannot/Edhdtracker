import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { dbExecute, dbQueryOne } from "@/lib/db";
import {
  appendAuditLog,
  getDeckAuditLogs,
  getDeckByIdForUser,
  getDeckTransferTasks,
} from "@/lib/deck-service";

interface RouteContext {
  params: Promise<{ id: string }>;
}

interface TransferAssignmentInput {
  cardName: string;
  donorDeckId: string;
  qty: number;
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
      assignments?: TransferAssignmentInput[];
    };

    const assignments = (body.assignments ?? []).filter(
      (a) => a.cardName && a.donorDeckId && a.qty > 0
    );
    const now = new Date().toISOString();

    // Direct activation when there are no transfer assignments
    if (assignments.length === 0) {
      await dbExecute(
        `UPDATE decks SET status = 'ACTIVE', updated_at = $1 WHERE id = $2 AND user_id = $3`,
        [now, id, user.id]
      );
      await appendAuditLog({
        userId: user.id,
        deckId: id,
        actionType: "ACTIVATE",
        message: `Activated deck "${deck.name}" (no cross-deck transfers required)`,
      });
      const updatedDeck = await getDeckByIdForUser(id, user.id);
      const auditLogs = await getDeckAuditLogs(id, 100);
      return NextResponse.json({
        deck: updatedDeck,
        transferTasks: [],
        auditLogs,
      });
    }

    // Clear any previous unfinished tasks for this destination deck before creating the new plan
    await dbExecute(
      `DELETE FROM transfer_tasks WHERE destination_deck_id = $1 AND user_id = $2`,
      [id, user.id]
    );

    const affectedDonorIds = new Set<string>();
    const donorNames: string[] = [];

    for (const item of assignments) {
      const donorDeck = await getDeckByIdForUser(item.donorDeckId, user.id);
      if (!donorDeck || donorDeck.id === id) continue;

      if (!affectedDonorIds.has(donorDeck.id)) {
        affectedDonorIds.add(donorDeck.id);
        donorNames.push(donorDeck.name);
      }

      // Check if donor card has customArt to carry over during transfer
      const donorCard = await dbQueryOne<{ custom_art_json: string | null }>(
        `SELECT custom_art_json FROM deck_cards WHERE deck_id = $1 AND LOWER(name) = $2`,
        [donorDeck.id, item.cardName.toLowerCase()]
      );

      await dbExecute(
        `INSERT INTO transfer_tasks (id, user_id, destination_deck_id, donor_deck_id, card_name, qty, completed, carried_custom_art_json, created_at, completed_at)
         VALUES ($1, $2, $3, $4, $5, $6, 0, $7, $8, NULL)`,
        [
          crypto.randomUUID(),
          user.id,
          id,
          donorDeck.id,
          item.cardName,
          Math.max(1, Math.floor(item.qty)),
          donorCard?.custom_art_json ?? null,
          now,
        ]
      );
    }

    // Deactivate every selected donor deck
    for (const donorId of affectedDonorIds) {
      await dbExecute(
        `UPDATE decks SET status = 'INACTIVE', updated_at = $1 WHERE id = $2 AND user_id = $3`,
        [now, donorId, user.id]
      );
      await appendAuditLog({
        userId: user.id,
        deckId: donorId,
        actionType: "DEACTIVATE",
        message: `Deactivated as donor deck for [${deck.name}] transfer plan`,
      });
    }

    // Set destination deck to SWAP_PENDING
    await dbExecute(
      `UPDATE decks SET status = 'SWAP_PENDING', updated_at = $1 WHERE id = $2 AND user_id = $3`,
      [now, id, user.id]
    );

    const totalCopies = assignments.reduce((s, a) => s + a.qty, 0);
    await appendAuditLog({
      userId: user.id,
      deckId: id,
      actionType: "ACTIVATE",
      message: `Initiated physical transfer plan (${totalCopies} cards from ${donorNames.join(", ")}) — status set to SWAP PENDING`,
    });

    const [updatedDeck, transferTasks, auditLogs] = await Promise.all([
      getDeckByIdForUser(id, user.id),
      getDeckTransferTasks(id, user.id),
      getDeckAuditLogs(id, 100),
    ]);

    return NextResponse.json({
      deck: updatedDeck,
      transferTasks,
      auditLogs,
    });
  } catch (err) {
    console.error("POST /api/decks/[id]/activate error:", err);
    return NextResponse.json(
      { error: "Failed to initiate activation / transfer plan" },
      { status: 500 }
    );
  }
}

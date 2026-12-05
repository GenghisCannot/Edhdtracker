import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { dbExecute, dbQueryOne } from "@/lib/db";
import {
  appendAuditLog,
  getCrossDeckOwnership,
  getDeckAuditLogs,
  getDeckByIdForUser,
  getDeckCards,
  getDeckTransferTasks,
} from "@/lib/deck-service";

interface RouteContext {
  params: Promise<{ id: string; taskId: string }>;
}

/**
 * Ticking off a physical transfer task:
 * - Decrements checked_count in the donor deck
 * - Increments checked_count in the destination deck
 * - Carries over any custom_art_json from donor card to destination card
 * - Logs the physical transfer in BOTH decks' Card Ownership History Logs
 */
export async function PATCH(req: Request, context: RouteContext) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { id, taskId } = await context.params;
    const destDeck = await getDeckByIdForUser(id, user.id);
    if (!destDeck) {
      return NextResponse.json({ error: "Deck not found" }, { status: 404 });
    }

    const task = await dbQueryOne<{
      id: string;
      user_id: string;
      destination_deck_id: string;
      donor_deck_id: string;
      card_name: string;
      qty: number;
      completed: number;
      carried_custom_art_json: string | null;
    }>(
      `SELECT * FROM transfer_tasks WHERE id = $1 AND destination_deck_id = $2 AND user_id = $3`,
      [taskId, id, user.id]
    );

    if (!task) {
      return NextResponse.json(
        { error: "Transfer task not found" },
        { status: 404 }
      );
    }

    const body = (await req.json()) as { completed?: boolean };
    const nextCompleted =
      body.completed !== undefined ? Boolean(body.completed) : !Boolean(task.completed);

    if (nextCompleted === Boolean(task.completed)) {
      const [cards, transferTasks, auditLogs, crossDeckOwnership] =
        await Promise.all([
          getDeckCards(id),
          getDeckTransferTasks(id, user.id),
          getDeckAuditLogs(id, 100),
          getCrossDeckOwnership(user.id, id),
        ]);
      return NextResponse.json({
        deck: destDeck,
        cards,
        transferTasks,
        auditLogs,
        crossDeckOwnership,
      });
    }

    const donorDeck = await getDeckByIdForUser(task.donor_deck_id, user.id);
    const donorName = donorDeck?.name ?? "Donor Deck";
    const now = new Date().toISOString();

    const donorCard = await dbQueryOne<{
      id: string;
      qty: number;
      checked_count: number;
      custom_art_json: string | null;
    }>(
      `SELECT id, qty, checked_count, custom_art_json FROM deck_cards WHERE deck_id = $1 AND LOWER(name) = $2`,
      [task.donor_deck_id, task.card_name.toLowerCase()]
    );

    const destCard = await dbQueryOne<{
      id: string;
      qty: number;
      checked_count: number;
      custom_art_json: string | null;
    }>(
      `SELECT id, qty, checked_count, custom_art_json FROM deck_cards WHERE deck_id = $1 AND LOWER(name) = $2`,
      [id, task.card_name.toLowerCase()]
    );

    if (nextCompleted) {
      // Decrement donor checked_count
      if (donorCard) {
        const nextDonorChecked = Math.max(
          0,
          Number(donorCard.checked_count) - Number(task.qty)
        );
        await dbExecute(
          `UPDATE deck_cards SET checked_count = $1 WHERE id = $2`,
          [nextDonorChecked, donorCard.id]
        );
      }

      // Increment destination checked_count and carry over customArt if present
      const carriedArt =
        donorCard?.custom_art_json ?? task.carried_custom_art_json ?? null;

      if (destCard) {
        const nextDestChecked = Math.min(
          Number(destCard.qty),
          Number(destCard.checked_count) + Number(task.qty)
        );
        const finalCustomArt = carriedArt ?? destCard.custom_art_json;
        await dbExecute(
          `UPDATE deck_cards SET checked_count = $1, custom_art_json = $2 WHERE id = $3`,
          [nextDestChecked, finalCustomArt, destCard.id]
        );
      }

      await dbExecute(
        `UPDATE transfer_tasks SET completed = 1, completed_at = $1, carried_custom_art_json = $2 WHERE id = $3`,
        [now, carriedArt, task.id]
      );

      // Log in BOTH decks' Card Ownership History Logs!
      await appendAuditLog({
        userId: user.id,
        deckId: id,
        actionType: "TRANSFER_IN",
        message: `Moved ${task.qty}x "${task.card_name}" from [${donorName}] to [${destDeck.name}]${carriedArt ? " (carried over custom printing)" : ""}`,
        metadata: {
          cardName: task.card_name,
          qty: task.qty,
          donorDeckId: task.donor_deck_id,
          donorDeckName: donorName,
        },
      });

      if (donorDeck) {
        await appendAuditLog({
          userId: user.id,
          deckId: donorDeck.id,
          actionType: "TRANSFER_OUT",
          message: `Transferred ${task.qty}x "${task.card_name}" out to [${destDeck.name}]`,
          metadata: {
            cardName: task.card_name,
            qty: task.qty,
            destinationDeckId: destDeck.id,
            destinationDeckName: destDeck.name,
          },
        });
      }
    } else {
      // Reverse the transfer if user unticks before final confirmation
      if (donorCard) {
        const nextDonorChecked = Math.min(
          Number(donorCard.qty),
          Number(donorCard.checked_count) + Number(task.qty)
        );
        await dbExecute(
          `UPDATE deck_cards SET checked_count = $1 WHERE id = $2`,
          [nextDonorChecked, donorCard.id]
        );
      }
      if (destCard) {
        const nextDestChecked = Math.max(
          0,
          Number(destCard.checked_count) - Number(task.qty)
        );
        await dbExecute(
          `UPDATE deck_cards SET checked_count = $1 WHERE id = $2`,
          [nextDestChecked, destCard.id]
        );
      }

      await dbExecute(
        `UPDATE transfer_tasks SET completed = 0, completed_at = NULL WHERE id = $1`,
        [task.id]
      );

      await appendAuditLog({
        userId: user.id,
        deckId: id,
        actionType: "VERIFY",
        message: `Undid physical transfer of ${task.qty}x "${task.card_name}" back to [${donorName}]`,
      });
    }

    await dbExecute(`UPDATE decks SET updated_at = $1 WHERE id = $2`, [now, id]);
    if (donorDeck) {
      await dbExecute(`UPDATE decks SET updated_at = $1 WHERE id = $2`, [
        now,
        donorDeck.id,
      ]);
    }

    const [updatedDeck, cards, transferTasks, auditLogs, crossDeckOwnership] =
      await Promise.all([
        getDeckByIdForUser(id, user.id),
        getDeckCards(id),
        getDeckTransferTasks(id, user.id),
        getDeckAuditLogs(id, 100),
        getCrossDeckOwnership(user.id, id),
      ]);

    return NextResponse.json({
      deck: updatedDeck,
      cards,
      transferTasks,
      auditLogs,
      crossDeckOwnership,
    });
  } catch (err) {
    console.error("PATCH /api/decks/[id]/transfers/[taskId] error:", err);
    return NextResponse.json(
      { error: "Failed to toggle transfer task" },
      { status: 500 }
    );
  }
}

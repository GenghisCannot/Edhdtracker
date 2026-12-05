import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { dbExecute, dbQueryOne } from "@/lib/db";
import {
  appendAuditLog,
  getDeckAuditLogs,
  getDeckByIdForUser,
  getDeckCards,
  mapDeckCardRow,
} from "@/lib/deck-service";
import { fetchScryfallNamed } from "@/lib/scryfall";
import type { ScryfallCardMeta } from "@/lib/types";

interface RouteContext {
  params: Promise<{ id: string; cardId: string }>;
}

/**
 * Swap / Replace a Card in a Deck (e.g., 1x Silent Clearing -> 1x Swamp):
 * - Supports quantity selector (1..outgoing.qty)
 * - Smart merges into existing card if incomingCardName already exists in the deck
 * - Handles verification state accurately & notes when verified outgoing copies return to binder
 * - Automatically appends a timestamped entry to the deck's Card Ownership History Log
 */
export async function POST(req: Request, context: RouteContext) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id, cardId } = await context.params;
    const deck = await getDeckByIdForUser(id, user.id);
    if (!deck) {
      return NextResponse.json({ error: "Deck not found" }, { status: 404 });
    }

    const outgoingRow = await dbQueryOne<{
      id: string;
      deck_id: string;
      name: string;
      qty: number;
      checked_count: number;
      mana_cost: string | null;
      type_line: string | null;
      category: string;
      image_uri: string | null;
      art_crop_uri: string | null;
      set_code: string | null;
      set_name: string | null;
      collector_number: string | null;
      custom_art_json: string | null;
    }>(`SELECT * FROM deck_cards WHERE id = $1 AND deck_id = $2`, [cardId, id]);

    if (!outgoingRow) {
      return NextResponse.json(
        { error: "Outgoing card not found in deck" },
        { status: 404 }
      );
    }

    const outgoing = mapDeckCardRow(outgoingRow);

    const body = (await req.json()) as {
      incomingCardName?: string;
      swapQty?: number;
      markIncomingVerified?: boolean;
      incomingMeta?: ScryfallCardMeta | null;
    };

    const rawIncomingName = body.incomingCardName?.trim() ?? "";
    if (!rawIncomingName) {
      return NextResponse.json(
        { error: "Please select a replacement card." },
        { status: 400 }
      );
    }

    const swapQty = Math.max(
      1,
      Math.min(outgoing.qty, Math.floor(body.swapQty ?? 1))
    );
    const markIncomingVerified = Boolean(body.markIncomingVerified);

    // Resolve Scryfall metadata for the incoming card
    const incomingMeta =
      body.incomingMeta ?? (await fetchScryfallNamed(rawIncomingName));
    const canonicalIncomingName = incomingMeta?.name ?? rawIncomingName;

    if (canonicalIncomingName.toLowerCase() === outgoing.name.toLowerCase()) {
      return NextResponse.json(
        { error: "Replacement card must be different from the outgoing card." },
        { status: 400 }
      );
    }

    // Track how many verified copies of outgoing card are returning to binder/collection
    const remainingOutgoingQty = outgoing.qty - swapQty;
    const remainingOutgoingChecked = Math.min(
      outgoing.checkedCount,
      remainingOutgoingQty
    );
    const returnedVerifiedCopies =
      outgoing.checkedCount - remainingOutgoingChecked;

    // 1. Update or delete outgoing card
    if (remainingOutgoingQty <= 0) {
      await dbExecute(`DELETE FROM deck_cards WHERE id = $1`, [outgoing.id]);
    } else {
      await dbExecute(
        `UPDATE deck_cards SET qty = $1, checked_count = $2 WHERE id = $3`,
        [remainingOutgoingQty, remainingOutgoingChecked, outgoing.id]
      );
    }

    // 2. Check if incoming card already exists in this deck -> merge quantities cleanly!
    const existingIncomingRow = await dbQueryOne<typeof outgoingRow>(
      `SELECT * FROM deck_cards WHERE deck_id = $1 AND LOWER(name) = $2`,
      [id, canonicalIncomingName.toLowerCase()]
    );

    let mergedIntoExisting = false;
    let finalIncomingQty = swapQty;

    if (existingIncomingRow) {
      mergedIntoExisting = true;
      finalIncomingQty = Number(existingIncomingRow.qty) + swapQty;
      const addedVerified = markIncomingVerified ? swapQty : 0;
      const finalChecked = Math.min(
        finalIncomingQty,
        Number(existingIncomingRow.checked_count) + addedVerified
      );
      await dbExecute(
        `UPDATE deck_cards SET qty = $1, checked_count = $2 WHERE id = $3`,
        [finalIncomingQty, finalChecked, existingIncomingRow.id]
      );
    } else {
      const newCardId = crypto.randomUUID();
      const initialChecked = markIncomingVerified ? swapQty : 0;
      await dbExecute(
        `INSERT INTO deck_cards (id, deck_id, name, qty, checked_count, mana_cost, type_line, category, image_uri, art_crop_uri, set_code, set_name, collector_number, custom_art_json)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NULL)`,
        [
          newCardId,
          id,
          canonicalIncomingName,
          swapQty,
          initialChecked,
          incomingMeta?.manaCost ?? null,
          incomingMeta?.typeLine ?? null,
          incomingMeta?.category ?? "Other",
          incomingMeta?.imageUri ?? null,
          incomingMeta?.artCropUri ?? null,
          incomingMeta?.setCode ?? null,
          incomingMeta?.setName ?? null,
          incomingMeta?.collectorNumber ?? null,
        ]
      );
    }

    // 3. Update deck timestamp & append audit log
    await dbExecute(`UPDATE decks SET updated_at = $1 WHERE id = $2`, [
      new Date().toISOString(),
      id,
    ]);

    const notes: string[] = [];
    if (mergedIntoExisting) {
      notes.push(`merged into ${finalIncomingQty}x ${canonicalIncomingName}`);
    }
    if (returnedVerifiedCopies > 0) {
      notes.push(
        `${returnedVerifiedCopies}x ${outgoing.name} returned to binder`
      );
    }
    if (markIncomingVerified) {
      notes.push("replacement marked verified");
    }
    const suffix = notes.length > 0 ? ` (${notes.join("; ")})` : "";
    const message = `Swapped out ${swapQty}x ${outgoing.name} for ${swapQty}x ${canonicalIncomingName}${suffix}`;

    const auditEntry = await appendAuditLog({
      userId: user.id,
      deckId: id,
      actionType: "SWAP",
      message,
      metadata: {
        outgoingCard: outgoing.name,
        incomingCard: canonicalIncomingName,
        swapQty,
        mergedIntoExisting,
        finalIncomingQty,
        returnedVerifiedCopies,
        markIncomingVerified,
      },
    });

    const [updatedDeck, cards, auditLogs] = await Promise.all([
      getDeckByIdForUser(id, user.id),
      getDeckCards(id),
      getDeckAuditLogs(id, 100),
    ]);

    return NextResponse.json({
      deck: updatedDeck,
      cards,
      auditLogs,
      auditEntry,
      mergedIntoExisting,
      finalIncomingQty,
      returnedVerifiedCopies,
    });
  } catch (err) {
    console.error("POST /api/decks/[id]/cards/[cardId]/swap error:", err);
    return NextResponse.json(
      { error: "Failed to swap card" },
      { status: 500 }
    );
  }
}

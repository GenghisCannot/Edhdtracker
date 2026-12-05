import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { dbExecute, dbQueryOne } from "@/lib/db";
import {
  appendAuditLog,
  getDeckByIdForUser,
  mapDeckCardRow,
} from "@/lib/deck-service";
import type { CustomArt } from "@/lib/types";

interface RouteContext {
  params: Promise<{ id: string; cardId: string }>;
}

export async function PATCH(req: Request, context: RouteContext) {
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

    const existingRow = await dbQueryOne<{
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

    if (!existingRow) {
      return NextResponse.json({ error: "Card not found" }, { status: 404 });
    }

    const existing = mapDeckCardRow(existingRow);

    const body = (await req.json()) as {
      checkedCount?: number;
      qty?: number;
      customArt?: CustomArt | null;
    };

    const nextQty =
      body.qty !== undefined ? Math.max(1, Math.floor(body.qty)) : existing.qty;
    const rawChecked =
      body.checkedCount !== undefined
        ? Math.floor(body.checkedCount)
        : existing.checkedCount;
    const nextChecked = Math.max(0, Math.min(nextQty, rawChecked));

    const nextCustomArtJson =
      body.customArt !== undefined
        ? body.customArt
          ? JSON.stringify(body.customArt)
          : null
        : existingRow.custom_art_json;

    await dbExecute(
      `UPDATE deck_cards
       SET qty = $1, checked_count = $2, custom_art_json = $3
       WHERE id = $4 AND deck_id = $5`,
      [nextQty, nextChecked, nextCustomArtJson, cardId, id]
    );

    await dbExecute(`UPDATE decks SET updated_at = $1 WHERE id = $2`, [
      new Date().toISOString(),
      id,
    ]);

    if (nextChecked !== existing.checkedCount) {
      const diff = nextChecked - existing.checkedCount;
      await appendAuditLog({
        userId: user.id,
        deckId: id,
        actionType: "VERIFY",
        message:
          diff > 0
            ? `Verified ${diff}x "${existing.name}" (${nextChecked}/${nextQty})`
            : `Unverified ${Math.abs(diff)}x "${existing.name}" (${nextChecked}/${nextQty})`,
      });
    } else if (body.customArt !== undefined) {
      await appendAuditLog({
        userId: user.id,
        deckId: id,
        actionType: "VERIFY",
        message: body.customArt
          ? `Updated printing art for "${existing.name}" to ${body.customArt.setName} (${body.customArt.setCode})`
          : `Reset printing art for "${existing.name}" to default`,
      });
    }

    const updatedRow = await dbQueryOne<typeof existingRow>(
      `SELECT * FROM deck_cards WHERE id = $1`,
      [cardId]
    );
    const updatedDeck = await getDeckByIdForUser(id, user.id);

    return NextResponse.json({
      card: updatedRow ? mapDeckCardRow(updatedRow) : null,
      deck: updatedDeck,
    });
  } catch (err) {
    console.error("PATCH /api/decks/[id]/cards/[cardId] error:", err);
    return NextResponse.json(
      { error: "Failed to update card" },
      { status: 500 }
    );
  }
}

export async function DELETE(_req: Request, context: RouteContext) {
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

    const existing = await dbQueryOne<{ name: string; qty: number }>(
      `SELECT name, qty FROM deck_cards WHERE id = $1 AND deck_id = $2`,
      [cardId, id]
    );
    if (!existing) {
      return NextResponse.json({ error: "Card not found" }, { status: 404 });
    }

    await dbExecute(`DELETE FROM deck_cards WHERE id = $1 AND deck_id = $2`, [
      cardId,
      id,
    ]);

    await appendAuditLog({
      userId: user.id,
      deckId: id,
      actionType: "SWAP",
      message: `Removed ${existing.qty}x "${existing.name}" from deck`,
    });

    return NextResponse.json({ deleted: true });
  } catch (err) {
    console.error("DELETE /api/decks/[id]/cards/[cardId] error:", err);
    return NextResponse.json(
      { error: "Failed to remove card" },
      { status: 500 }
    );
  }
}

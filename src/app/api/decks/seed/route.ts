import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { dbExecute } from "@/lib/db";
import { appendAuditLog, getUserDecks } from "@/lib/deck-service";
import { SAMPLE_DECKS } from "@/lib/sample-decks";
import { fetchScryfallBatch } from "@/lib/scryfall";

export async function POST() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Collect all unique card names across sample decks for a single fast Scryfall batch fetch
    const allCardNames = new Set<string>();
    for (const deck of SAMPLE_DECKS) {
      allCardNames.add(deck.commanderName);
      for (const c of deck.cards) {
        allCardNames.add(c.name);
      }
    }

    const scryfallMap = await fetchScryfallBatch(Array.from(allCardNames));

    // Avoid duplicating existing sample decks with the same name for this user
    const existingDecks = await getUserDecks(user.id);
    const existingNames = new Set(existingDecks.map((d) => d.name.toLowerCase()));

    const createdDeckIds: string[] = [];
    const now = new Date().toISOString();

    for (const spec of SAMPLE_DECKS) {
      if (existingNames.has(spec.name.toLowerCase())) {
        continue;
      }

      const cmdMeta = scryfallMap.get(spec.commanderName.toLowerCase()) ?? null;
      const deckId = crypto.randomUUID();

      await dbExecute(
        `INSERT INTO decks (id, user_id, name, commander_name, commander_art_crop, commander_image, sleeve_color, status, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)`,
        [
          deckId,
          user.id,
          spec.name,
          cmdMeta?.name ?? spec.commanderName,
          cmdMeta?.artCropUri ?? null,
          cmdMeta?.imageUri ?? null,
          spec.sleeveColor,
          spec.status,
          now,
        ]
      );

      for (const cardSpec of spec.cards) {
        const meta = scryfallMap.get(cardSpec.name.toLowerCase()) ?? null;
        const cardId = crypto.randomUUID();
        await dbExecute(
          `INSERT INTO deck_cards (id, deck_id, name, qty, checked_count, mana_cost, type_line, category, image_uri, art_crop_uri, set_code, set_name, collector_number, custom_art_json)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NULL)`,
          [
            cardId,
            deckId,
            meta?.name ?? cardSpec.name,
            cardSpec.qty,
            cardSpec.checkedCount,
            meta?.manaCost ?? null,
            meta?.typeLine ?? null,
            meta?.category ?? "Other",
            meta?.imageUri ?? null,
            meta?.artCropUri ?? null,
            meta?.setCode ?? null,
            meta?.setName ?? null,
            meta?.collectorNumber ?? null,
          ]
        );
      }

      const totalQty = spec.cards.reduce((sum, c) => sum + c.qty, 0);
      const verifiedQty = spec.cards.reduce((sum, c) => sum + c.checkedCount, 0);

      await appendAuditLog({
        userId: user.id,
        deckId,
        actionType: "CREATED",
        message: `Loaded sample deck "${spec.name}" (${verifiedQty}/${totalQty} cards verified)`,
      });

      createdDeckIds.push(deckId);
    }

    const decks = await getUserDecks(user.id);
    return NextResponse.json({
      createdCount: createdDeckIds.length,
      decks,
    });
  } catch (err) {
    console.error("POST /api/decks/seed error:", err);
    return NextResponse.json(
      { error: "Failed to seed sample decks" },
      { status: 500 }
    );
  }
}

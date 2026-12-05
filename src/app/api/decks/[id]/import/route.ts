import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { dbExecute } from "@/lib/db";
import { parseRawDecklist } from "@/lib/decklist";
import {
  appendAuditLog,
  getDeckByIdForUser,
  getDeckCards,
} from "@/lib/deck-service";
import { fetchScryfallBatch } from "@/lib/scryfall";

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

    const body = (await req.json()) as {
      rawText?: string;
      mode?: "replace" | "merge";
    };

    const rawText = body.rawText ?? "";
    const mode = body.mode === "merge" ? "merge" : "replace";
    const parsed = parseRawDecklist(rawText);

    if (parsed.length === 0) {
      return NextResponse.json(
        { error: "No valid card lines were found in the pasted decklist." },
        { status: 400 }
      );
    }

    // Batch-fetch card metadata from Scryfall
    const scryfallMap = await fetchScryfallBatch(parsed.map((p) => p.name));

    // Normalize canonical Scryfall names and re-deduplicate in case two aliases map to the same card
    const canonicalMap = new Map<
      string,
      { name: string; qty: number; metaKey: string }
    >();
    for (const entry of parsed) {
      const meta = scryfallMap.get(entry.name.toLowerCase());
      const canonicalName = meta?.name ?? entry.name;
      const key = canonicalName.toLowerCase();
      const prev = canonicalMap.get(key);
      if (prev) {
        prev.qty += entry.qty;
      } else {
        canonicalMap.set(key, {
          name: canonicalName,
          qty: entry.qty,
          metaKey: entry.name.toLowerCase(),
        });
      }
    }

    const sortedCanonical = Array.from(canonicalMap.values()).sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" })
    );

    const existingCards = await getDeckCards(id);
    const existingByLower = new Map(
      existingCards.map((c) => [c.name.toLowerCase(), c])
    );

    if (mode === "replace") {
      // Preserve checkedCount and customArt for cards that remain in the decklist
      await dbExecute(`DELETE FROM deck_cards WHERE deck_id = $1`, [id]);

      for (const item of sortedCanonical) {
        const prev = existingByLower.get(item.name.toLowerCase());
        const meta =
          scryfallMap.get(item.name.toLowerCase()) ??
          scryfallMap.get(item.metaKey) ??
          null;
        const preservedChecked = prev
          ? Math.min(prev.checkedCount, item.qty)
          : 0;
        const customArtJson = prev?.customArt
          ? JSON.stringify(prev.customArt)
          : null;

        await dbExecute(
          `INSERT INTO deck_cards (id, deck_id, name, qty, checked_count, mana_cost, type_line, category, image_uri, art_crop_uri, set_code, set_name, collector_number, custom_art_json)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
          [
            crypto.randomUUID(),
            id,
            item.name,
            item.qty,
            preservedChecked,
            meta?.manaCost ?? prev?.manaCost ?? null,
            meta?.typeLine ?? prev?.typeLine ?? null,
            meta?.category ?? prev?.category ?? "Other",
            meta?.imageUri ?? prev?.imageUri ?? null,
            meta?.artCropUri ?? prev?.artCropUri ?? null,
            meta?.setCode ?? prev?.setCode ?? null,
            meta?.setName ?? prev?.setName ?? null,
            meta?.collectorNumber ?? prev?.collectorNumber ?? null,
            customArtJson,
          ]
        );
      }
    } else {
      // Merge mode: sum quantities for matching names, insert new cards
      for (const item of sortedCanonical) {
        const prev = existingByLower.get(item.name.toLowerCase());
        if (prev) {
          await dbExecute(
            `UPDATE deck_cards SET qty = $1 WHERE id = $2`,
            [prev.qty + item.qty, prev.id]
          );
        } else {
          const meta =
            scryfallMap.get(item.name.toLowerCase()) ??
            scryfallMap.get(item.metaKey) ??
            null;
          await dbExecute(
            `INSERT INTO deck_cards (id, deck_id, name, qty, checked_count, mana_cost, type_line, category, image_uri, art_crop_uri, set_code, set_name, collector_number, custom_art_json)
             VALUES ($1, $2, $3, $4, 0, $5, $6, $7, $8, $9, $10, $11, $12, NULL)`,
            [
              crypto.randomUUID(),
              id,
              item.name,
              item.qty,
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
      }
    }

    const totalImportedCopies = sortedCanonical.reduce((s, c) => s + c.qty, 0);
    await dbExecute(`UPDATE decks SET updated_at = $1 WHERE id = $2`, [
      new Date().toISOString(),
      id,
    ]);

    await appendAuditLog({
      userId: user.id,
      deckId: id,
      actionType: "IMPORT",
      message:
        mode === "replace"
          ? `Imported ${totalImportedCopies} cards (${sortedCanonical.length} unique) — replaced decklist`
          : `Merged ${totalImportedCopies} cards (${sortedCanonical.length} unique) into decklist`,
    });

    const cards = await getDeckCards(id);
    const updatedDeck = await getDeckByIdForUser(id, user.id);
    return NextResponse.json({
      deck: updatedDeck,
      cards,
      importedUnique: sortedCanonical.length,
      importedCopies: totalImportedCopies,
    });
  } catch (err) {
    console.error("POST /api/decks/[id]/import error:", err);
    return NextResponse.json(
      { error: "Failed to import decklist" },
      { status: 500 }
    );
  }
}

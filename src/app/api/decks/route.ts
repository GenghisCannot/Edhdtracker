import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { dbExecute } from "@/lib/db";
import { appendAuditLog, getDeckByIdForUser, getUserDecks } from "@/lib/deck-service";
import { fetchScryfallNamed } from "@/lib/scryfall";

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const decks = await getUserDecks(user.id);
    return NextResponse.json({ decks });
  } catch (err) {
    console.error("GET /api/decks error:", err);
    return NextResponse.json({ error: "Failed to load decks" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await req.json()) as {
      name?: string;
      commanderName?: string;
      sleeveColor?: string;
    };

    const name = body.name?.trim();
    if (!name) {
      return NextResponse.json({ error: "Deck name is required." }, { status: 400 });
    }

    const commanderName = body.commanderName?.trim() || null;
    const sleeveColor = body.sleeveColor?.trim() || "Obsidian Black";

    let commanderArtCrop: string | null = null;
    let commanderImage: string | null = null;
    let commanderMeta = null;

    if (commanderName) {
      commanderMeta = await fetchScryfallNamed(commanderName);
      if (commanderMeta) {
        commanderArtCrop = commanderMeta.artCropUri;
        commanderImage = commanderMeta.imageUri;
      }
    }

    const deckId = crypto.randomUUID();
    const now = new Date().toISOString();

    await dbExecute(
      `INSERT INTO decks (id, user_id, name, commander_name, commander_art_crop, commander_image, sleeve_color, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'INACTIVE', $8, $8)`,
      [
        deckId,
        user.id,
        name,
        commanderMeta?.name ?? commanderName,
        commanderArtCrop,
        commanderImage,
        sleeveColor,
        now,
      ]
    );

    // If a commander was provided, also add it as the first card in the deck
    if (commanderMeta || commanderName) {
      const cardId = crypto.randomUUID();
      await dbExecute(
        `INSERT INTO deck_cards (id, deck_id, name, qty, checked_count, mana_cost, type_line, category, image_uri, art_crop_uri, set_code, set_name, collector_number, custom_art_json)
         VALUES ($1, $2, $3, 1, 0, $4, $5, $6, $7, $8, $9, $10, $11, NULL)`,
        [
          cardId,
          deckId,
          commanderMeta?.name ?? commanderName!,
          commanderMeta?.manaCost ?? null,
          commanderMeta?.typeLine ?? null,
          commanderMeta?.category ?? "Creature",
          commanderMeta?.imageUri ?? null,
          commanderMeta?.artCropUri ?? null,
          commanderMeta?.setCode ?? null,
          commanderMeta?.setName ?? null,
          commanderMeta?.collectorNumber ?? null,
        ]
      );
    }

    await appendAuditLog({
      userId: user.id,
      deckId,
      actionType: "CREATED",
      message: `Created deck "${name}"${commanderName ? ` led by ${commanderMeta?.name ?? commanderName}` : ""}`,
    });

    const deck = await getDeckByIdForUser(deckId, user.id);
    return NextResponse.json({ deck }, { status: 201 });
  } catch (err) {
    console.error("POST /api/decks error:", err);
    return NextResponse.json({ error: "Failed to create deck" }, { status: 500 });
  }
}

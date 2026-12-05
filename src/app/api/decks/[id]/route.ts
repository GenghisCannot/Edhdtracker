import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { dbExecute } from "@/lib/db";
import {
  appendAuditLog,
  getCrossDeckOwnership,
  getDeckAuditLogs,
  getDeckByIdForUser,
  getDeckCards,
  getDeckTransferTasks,
} from "@/lib/deck-service";
import type { DeckStatus } from "@/lib/types";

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

    const deck = await getDeckByIdForUser(id, user.id);
    if (!deck) {
      return NextResponse.json({ error: "Deck not found" }, { status: 404 });
    }

    const [cards, transferTasks, auditLogs, crossDeckOwnership] =
      await Promise.all([
        getDeckCards(id),
        getDeckTransferTasks(id, user.id),
        getDeckAuditLogs(id, 100),
        getCrossDeckOwnership(user.id, id),
      ]);

    return NextResponse.json({
      deck,
      cards,
      transferTasks,
      auditLogs,
      crossDeckOwnership,
    });
  } catch (err) {
    console.error("GET /api/decks/[id] error:", err);
    return NextResponse.json(
      { error: "Failed to load deck" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request, context: RouteContext) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { id } = await context.params;
    const existing = await getDeckByIdForUser(id, user.id);
    if (!existing) {
      return NextResponse.json({ error: "Deck not found" }, { status: 404 });
    }

    const body = (await req.json()) as {
      name?: string;
      sleeveColor?: string;
      status?: DeckStatus;
      commanderName?: string | null;
      commanderArtCrop?: string | null;
      commanderImage?: string | null;
    };

    const nextName = body.name?.trim() || existing.name;
    const nextSleeve = body.sleeveColor?.trim() || existing.sleeveColor;
    const nextStatus = body.status ?? existing.status;
    const nextCmdName =
      body.commanderName !== undefined
        ? body.commanderName
        : existing.commanderName;
    const nextCmdArtCrop =
      body.commanderArtCrop !== undefined
        ? body.commanderArtCrop
        : existing.commanderArtCrop;
    const nextCmdImage =
      body.commanderImage !== undefined
        ? body.commanderImage
        : existing.commanderImage;

    const now = new Date().toISOString();
    await dbExecute(
      `UPDATE decks
       SET name = $1, sleeve_color = $2, status = $3,
           commander_name = $4, commander_art_crop = $5, commander_image = $6,
           updated_at = $7
       WHERE id = $8 AND user_id = $9`,
      [
        nextName,
        nextSleeve,
        nextStatus,
        nextCmdName,
        nextCmdArtCrop,
        nextCmdImage,
        now,
        id,
        user.id,
      ]
    );

    if (
      body.commanderName !== undefined &&
      body.commanderName !== existing.commanderName
    ) {
      await appendAuditLog({
        userId: user.id,
        deckId: id,
        actionType: "COMMANDER",
        message: `Assigned Commander: ${nextCmdName ?? "None"}`,
      });
    }

    if (body.status && body.status !== existing.status) {
      await appendAuditLog({
        userId: user.id,
        deckId: id,
        actionType: body.status === "ACTIVE" ? "ACTIVATE" : "DEACTIVATE",
        message: `Changed deck status from ${existing.status.replace("_", " ")} to ${body.status.replace("_", " ")}`,
      });
    }

    const deck = await getDeckByIdForUser(id, user.id);
    return NextResponse.json({ deck });
  } catch (err) {
    console.error("PATCH /api/decks/[id] error:", err);
    return NextResponse.json(
      { error: "Failed to update deck" },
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
    const { id } = await context.params;
    const existing = await getDeckByIdForUser(id, user.id);
    if (!existing) {
      return NextResponse.json({ error: "Deck not found" }, { status: 404 });
    }

    await dbExecute(`DELETE FROM decks WHERE id = $1 AND user_id = $2`, [
      id,
      user.id,
    ]);

    return NextResponse.json({ deleted: true, id });
  } catch (err) {
    console.error("DELETE /api/decks/[id] error:", err);
    return NextResponse.json(
      { error: "Failed to delete deck" },
      { status: 500 }
    );
  }
}

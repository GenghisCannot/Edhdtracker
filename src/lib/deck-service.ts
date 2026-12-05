import crypto from "node:crypto";
import { dbExecute, dbQuery, dbQueryOne } from "./db";
import type {
  AuditActionType,
  AuditLogEntry,
  CardCategory,
  ConflictAnalysisResponse,
  ConflictCardItem,
  ConflictDonorOption,
  CrossDeckOwnerEntry,
  CustomArt,
  DeckCard,
  DeckStatus,
  DeckSummary,
  DonorDeckStrategy,
  TransferTask,
} from "./types";

interface DeckRow {
  id: string;
  user_id: string;
  name: string;
  commander_name: string | null;
  commander_art_crop: string | null;
  commander_image: string | null;
  sleeve_color: string;
  status: string;
  created_at: string;
  updated_at: string;
  total_cards?: number | string | null;
  verified_cards?: number | string | null;
  pending_tasks?: number | string | null;
}

interface DeckCardRow {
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
}

interface TransferTaskRow {
  id: string;
  user_id: string;
  destination_deck_id: string;
  donor_deck_id: string;
  donor_deck_name: string;
  donor_commander_image: string | null;
  donor_sleeve_color: string;
  card_name: string;
  card_image_uri: string | null;
  card_set_code: string | null;
  card_set_name: string | null;
  qty: number;
  completed: number;
  carried_custom_art_json: string | null;
  created_at: string;
  completed_at: string | null;
}

interface AuditLogRow {
  id: string;
  user_id: string;
  deck_id: string;
  action_type: string;
  message: string;
  metadata_json: string | null;
  created_at: string;
}

export function safeParseJson<T>(raw: string | null | undefined): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function mapDeckRow(row: DeckRow): DeckSummary {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    commanderName: row.commander_name,
    commanderArtCrop: row.commander_art_crop,
    commanderImage: row.commander_image,
    sleeveColor: row.sleeve_color || "Obsidian Black",
    status: row.status as DeckStatus,
    totalCards: Number(row.total_cards ?? 0),
    verifiedCards: Number(row.verified_cards ?? 0),
    pendingTasksCount: Number(row.pending_tasks ?? 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapDeckCardRow(row: DeckCardRow): DeckCard {
  return {
    id: row.id,
    deckId: row.deck_id,
    name: row.name,
    qty: Number(row.qty),
    checkedCount: Number(row.checked_count),
    manaCost: row.mana_cost,
    typeLine: row.type_line,
    category: (row.category as CardCategory) || "Other",
    imageUri: row.image_uri,
    artCropUri: row.art_crop_uri,
    setCode: row.set_code,
    setName: row.set_name,
    collectorNumber: row.collector_number,
    customArt: safeParseJson<CustomArt>(row.custom_art_json),
  };
}

export async function appendAuditLog(params: {
  userId: string;
  deckId: string;
  actionType: AuditActionType;
  message: string;
  metadata?: Record<string, unknown>;
}): Promise<AuditLogEntry> {
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const metadataJson = params.metadata ? JSON.stringify(params.metadata) : null;

  await dbExecute(
    `INSERT INTO audit_logs (id, user_id, deck_id, action_type, message, metadata_json, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      id,
      params.userId,
      params.deckId,
      params.actionType,
      params.message,
      metadataJson,
      createdAt,
    ]
  );

  return {
    id,
    userId: params.userId,
    deckId: params.deckId,
    actionType: params.actionType,
    message: params.message,
    metadata: params.metadata ?? null,
    createdAt,
  };
}

export async function getUserDecks(userId: string): Promise<DeckSummary[]> {
  const rows = await dbQuery<DeckRow>(
    `SELECT
       d.*,
       COALESCE((SELECT SUM(dc.qty) FROM deck_cards dc WHERE dc.deck_id = d.id), 0) AS total_cards,
       COALESCE((SELECT SUM(dc.checked_count) FROM deck_cards dc WHERE dc.deck_id = d.id), 0) AS verified_cards,
       COALESCE((SELECT COUNT(*) FROM transfer_tasks tt WHERE tt.destination_deck_id = d.id AND tt.completed = 0), 0) AS pending_tasks
     FROM decks d
     WHERE d.user_id = $1
     ORDER BY
       CASE d.status WHEN 'SWAP_PENDING' THEN 0 WHEN 'ACTIVE' THEN 1 ELSE 2 END,
       d.updated_at DESC`,
    [userId]
  );
  return rows.map(mapDeckRow);
}

export async function getDeckByIdForUser(
  deckId: string,
  userId: string
): Promise<DeckSummary | null> {
  const row = await dbQueryOne<DeckRow>(
    `SELECT
       d.*,
       COALESCE((SELECT SUM(dc.qty) FROM deck_cards dc WHERE dc.deck_id = d.id), 0) AS total_cards,
       COALESCE((SELECT SUM(dc.checked_count) FROM deck_cards dc WHERE dc.deck_id = d.id), 0) AS verified_cards,
       COALESCE((SELECT COUNT(*) FROM transfer_tasks tt WHERE tt.destination_deck_id = d.id AND tt.completed = 0), 0) AS pending_tasks
     FROM decks d
     WHERE d.id = $1 AND d.user_id = $2`,
    [deckId, userId]
  );
  return row ? mapDeckRow(row) : null;
}

export async function getDeckCards(deckId: string): Promise<DeckCard[]> {
  const rows = await dbQuery<DeckCardRow>(
    `SELECT * FROM deck_cards WHERE deck_id = $1 ORDER BY LOWER(name) ASC`,
    [deckId]
  );
  return rows.map(mapDeckCardRow);
}

export async function getDeckAuditLogs(
  deckId: string,
  limit = 100
): Promise<AuditLogEntry[]> {
  const rows = await dbQuery<AuditLogRow>(
    `SELECT * FROM audit_logs WHERE deck_id = $1 ORDER BY created_at DESC LIMIT $2`,
    [deckId, limit]
  );
  return rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    deckId: r.deck_id,
    actionType: r.action_type as AuditActionType,
    message: r.message,
    metadata: safeParseJson<Record<string, unknown>>(r.metadata_json),
    createdAt: r.created_at,
  }));
}

export async function getDeckTransferTasks(
  deckId: string,
  userId: string
): Promise<TransferTask[]> {
  const rows = await dbQuery<TransferTaskRow>(
    `SELECT
       tt.id,
       tt.user_id,
       tt.destination_deck_id,
       tt.donor_deck_id,
       donor.name AS donor_deck_name,
       donor.commander_image AS donor_commander_image,
       donor.sleeve_color AS donor_sleeve_color,
       tt.card_name,
       dc.image_uri AS card_image_uri,
       dc.set_code AS card_set_code,
       dc.set_name AS card_set_name,
       tt.qty,
       tt.completed,
       tt.carried_custom_art_json,
       tt.created_at,
       tt.completed_at
     FROM transfer_tasks tt
     INNER JOIN decks donor ON donor.id = tt.donor_deck_id
     LEFT JOIN deck_cards dc ON dc.deck_id = tt.destination_deck_id AND LOWER(dc.name) = LOWER(tt.card_name)
     WHERE tt.destination_deck_id = $1 AND tt.user_id = $2
     ORDER BY donor.name ASC, LOWER(tt.card_name) ASC`,
    [deckId, userId]
  );

  return rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    destinationDeckId: r.destination_deck_id,
    donorDeckId: r.donor_deck_id,
    donorDeckName: r.donor_deck_name,
    donorCommanderImage: r.donor_commander_image,
    donorSleeveColor: r.donor_sleeve_color || "Obsidian Black",
    cardName: r.card_name,
    cardImageUri: r.card_image_uri,
    cardSetCode: r.card_set_code,
    cardSetName: r.card_set_name,
    qty: Number(r.qty),
    completed: Boolean(r.completed),
    carriedCustomArt: safeParseJson<CustomArt>(r.carried_custom_art_json),
    createdAt: r.created_at,
    completedAt: r.completed_at,
  }));
}

/**
 * Returns a map from lowercased card name -> verified copies held in OTHER decks owned by the user.
 */
export async function getCrossDeckOwnership(
  userId: string,
  excludeDeckId?: string
): Promise<Record<string, CrossDeckOwnerEntry[]>> {
  const rows = await dbQuery<{
    card_name: string;
    deck_id: string;
    deck_name: string;
    commander_image: string | null;
    commander_art_crop: string | null;
    sleeve_color: string;
    status: string;
    checked_count: number;
    custom_art_json: string | null;
    set_code: string | null;
    set_name: string | null;
  }>(
    excludeDeckId
      ? `SELECT
           dc.name AS card_name,
           d.id AS deck_id,
           d.name AS deck_name,
           d.commander_image,
           d.commander_art_crop,
           d.sleeve_color,
           d.status,
           dc.checked_count,
           dc.custom_art_json,
           dc.set_code,
           dc.set_name
         FROM deck_cards dc
         INNER JOIN decks d ON d.id = dc.deck_id
         WHERE d.user_id = $1 AND d.id != $2 AND dc.checked_count > 0
         ORDER BY d.name ASC`
      : `SELECT
           dc.name AS card_name,
           d.id AS deck_id,
           d.name AS deck_name,
           d.commander_image,
           d.commander_art_crop,
           d.sleeve_color,
           d.status,
           dc.checked_count,
           dc.custom_art_json,
           dc.set_code,
           dc.set_name
         FROM deck_cards dc
         INNER JOIN decks d ON d.id = dc.deck_id
         WHERE d.user_id = $1 AND dc.checked_count > 0
         ORDER BY d.name ASC`,
    excludeDeckId ? [userId, excludeDeckId] : [userId]
  );

  const map: Record<string, CrossDeckOwnerEntry[]> = {};
  for (const r of rows) {
    const key = r.card_name.toLowerCase();
    if (!map[key]) map[key] = [];
    map[key].push({
      deckId: r.deck_id,
      deckName: r.deck_name,
      commanderImage: r.commander_image,
      commanderArtCrop: r.commander_art_crop,
      sleeveColor: r.sleeve_color || "Obsidian Black",
      status: r.status as DeckStatus,
      checkedCount: Number(r.checked_count),
      customArt: safeParseJson<CustomArt>(r.custom_art_json),
      setCode: r.set_code,
      setName: r.set_name,
    });
  }
  return map;
}

export async function analyzeDeckConflicts(
  deckId: string,
  userId: string
): Promise<ConflictAnalysisResponse | null> {
  const deck = await getDeckByIdForUser(deckId, userId);
  if (!deck) return null;

  const cards = await getDeckCards(deckId);
  const crossOwnership = await getCrossDeckOwnership(userId, deckId);

  // Also fetch commander names for donor decks
  const otherDecks = await dbQuery<{
    id: string;
    name: string;
    commander_name: string | null;
    commander_image: string | null;
    commander_art_crop: string | null;
    sleeve_color: string;
    status: string;
  }>(
    `SELECT id, name, commander_name, commander_image, commander_art_crop, sleeve_color, status
     FROM decks WHERE user_id = $1 AND id != $2`,
    [userId, deckId]
  );
  const deckMetaMap = new Map(otherDecks.map((d) => [d.id, d]));

  const conflicts: ConflictCardItem[] = [];
  let totalConflictCopies = 0;

  for (const card of cards) {
    const neededQty = card.qty - card.checkedCount;
    if (neededQty <= 0) continue;

    const owners = crossOwnership[card.name.toLowerCase()];
    if (!owners || owners.length === 0) continue;

    const donors: ConflictDonorOption[] = owners.map((o) => {
      const meta = deckMetaMap.get(o.deckId);
      return {
        deckId: o.deckId,
        deckName: o.deckName,
        commanderName: meta?.commander_name ?? null,
        commanderImage: o.commanderImage,
        commanderArtCrop: o.commanderArtCrop,
        sleeveColor: o.sleeveColor,
        status: o.status,
        availableQty: o.checkedCount,
        customArt: o.customArt,
        setCode: o.setCode,
        setName: o.setName,
      };
    });

    conflicts.push({
      cardId: card.id,
      cardName: card.name,
      neededQty,
      imageUri: card.customArt?.imageUri ?? card.imageUri,
      setCode: card.customArt?.setCode ?? card.setCode,
      setName: card.customArt?.setName ?? card.setName,
      customArt: card.customArt,
      donors,
    });
    totalConflictCopies += neededQty;
  }

  // Build donor deck strategies ranked by coverage %
  const strategyMap = new Map<
    string,
    {
      coveredCardNames: string[];
      coveredCopies: number;
    }
  >();

  for (const conflict of conflicts) {
    for (const donor of conflict.donors) {
      const entry = strategyMap.get(donor.deckId) ?? {
        coveredCardNames: [],
        coveredCopies: 0,
      };
      const supply = Math.min(conflict.neededQty, donor.availableQty);
      if (supply > 0) {
        entry.coveredCardNames.push(conflict.cardName);
        entry.coveredCopies += supply;
        strategyMap.set(donor.deckId, entry);
      }
    }
  }

  const donorStrategies: DonorDeckStrategy[] = [];
  for (const [donorId, stats] of strategyMap.entries()) {
    const meta = deckMetaMap.get(donorId);
    if (!meta) continue;
    const coveragePct =
      totalConflictCopies > 0
        ? Math.round((stats.coveredCopies / totalConflictCopies) * 100)
        : 0;
    const isSingleDeckMatch =
      totalConflictCopies > 0 && stats.coveredCopies >= totalConflictCopies;

    donorStrategies.push({
      deckId: donorId,
      deckName: meta.name,
      commanderName: meta.commander_name,
      commanderImage: meta.commander_image,
      commanderArtCrop: meta.commander_art_crop,
      sleeveColor: meta.sleeve_color || "Obsidian Black",
      status: meta.status as DeckStatus,
      coveredCardNames: stats.coveredCardNames,
      coveredCopies: stats.coveredCopies,
      totalConflictCopies,
      coveragePct,
      isSingleDeckMatch,
    });
  }

  // Sort: 100% single-deck matches first, then highest coveragePct, then INACTIVE donors preferred over ACTIVE
  donorStrategies.sort((a, b) => {
    if (a.isSingleDeckMatch !== b.isSingleDeckMatch) {
      return a.isSingleDeckMatch ? -1 : 1;
    }
    if (b.coveragePct !== a.coveragePct) return b.coveragePct - a.coveragePct;
    if (a.status !== b.status) {
      return a.status === "INACTIVE" ? -1 : 1;
    }
    return a.deckName.localeCompare(b.deckName);
  });

  return {
    deckId: deck.id,
    deckName: deck.name,
    commanderImage: deck.commanderImage,
    commanderArtCrop: deck.commanderArtCrop,
    totalCards: deck.totalCards,
    verifiedCards: deck.verifiedCards,
    totalConflictCards: conflicts.length,
    totalConflictCopies,
    conflicts,
    donorStrategies,
  };
}

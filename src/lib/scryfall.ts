import { dbExecute, dbQuery } from "./db";
import type { CardCategory, CustomArt, ScryfallCardMeta } from "./types";

const SCRYFALL_BASE = "https://api.scryfall.com";
const SCRYFALL_HEADERS = {
  "User-Agent": "EDHDeckTracker/1.0 (+https://github.com/GenghisCannot/Edhdtracker)",
  Accept: "application/json",
};

interface ScryfallRawCard {
  name: string;
  mana_cost?: string;
  type_line?: string;
  set?: string;
  set_name?: string;
  collector_number?: string;
  released_at?: string;
  image_uris?: {
    normal?: string;
    small?: string;
    art_crop?: string;
  };
  card_faces?: Array<{
    mana_cost?: string;
    type_line?: string;
    image_uris?: {
      normal?: string;
      small?: string;
      art_crop?: string;
    };
  }>;
}

export function classifyCardCategory(typeLine?: string | null): CardCategory {
  if (!typeLine) return "Other";
  const primary = typeLine.split("//")[0].toLowerCase();
  if (primary.includes("creature")) return "Creature";
  if (primary.includes("planeswalker")) return "Planeswalker";
  if (primary.includes("instant")) return "Instant";
  if (primary.includes("sorcery")) return "Sorcery";
  if (primary.includes("artifact")) return "Artifact";
  if (primary.includes("enchantment")) return "Enchantment";
  if (primary.includes("land")) return "Land";
  return "Other";
}

export function normalizeScryfallCard(raw: ScryfallRawCard): ScryfallCardMeta {
  const face0 = raw.card_faces?.[0];
  const imageUri =
    raw.image_uris?.normal ??
    raw.image_uris?.small ??
    face0?.image_uris?.normal ??
    face0?.image_uris?.small ??
    null;
  const artCropUri =
    raw.image_uris?.art_crop ??
    face0?.image_uris?.art_crop ??
    imageUri ??
    null;
  const manaCost = raw.mana_cost ?? face0?.mana_cost ?? null;
  const typeLine = raw.type_line ?? face0?.type_line ?? null;

  return {
    name: raw.name,
    manaCost,
    typeLine,
    category: classifyCardCategory(typeLine),
    imageUri,
    artCropUri,
    setCode: raw.set ? raw.set.toUpperCase() : null,
    setName: raw.set_name ?? null,
    collectorNumber: raw.collector_number ?? null,
    releasedAt: raw.released_at ?? null,
  };
}

async function cacheCards(cards: ScryfallCardMeta[]): Promise<void> {
  const now = new Date().toISOString();
  for (const card of cards) {
    const key = card.name.toLowerCase();
    const payload = JSON.stringify(card);
    try {
      await dbExecute(
        `INSERT INTO scryfall_cache (card_name_lower, payload_json, updated_at)
         VALUES ($1, $2, $3)
         ON CONFLICT (card_name_lower) DO UPDATE SET payload_json = $2, updated_at = $3`,
        [key, payload, now]
      );
    } catch {
      // Non-fatal cache write error
    }
  }
}

export async function fetchScryfallNamed(
  name: string
): Promise<ScryfallCardMeta | null> {
  const cleanName = name.trim();
  if (!cleanName) return null;

  const key = cleanName.toLowerCase();
  const cached = await dbQuery<{ payload_json: string }>(
    `SELECT payload_json FROM scryfall_cache WHERE card_name_lower = $1`,
    [key]
  );
  if (cached[0]) {
    try {
      return JSON.parse(cached[0].payload_json) as ScryfallCardMeta;
    } catch {
      // fall through
    }
  }

  try {
    const res = await fetch(
      `${SCRYFALL_BASE}/cards/named?fuzzy=${encodeURIComponent(cleanName)}`,
      { headers: SCRYFALL_HEADERS, cache: "no-store" }
    );
    if (!res.ok) return null;
    const raw = (await res.json()) as ScryfallRawCard;
    const normalized = normalizeScryfallCard(raw);
    await cacheCards([normalized]);
    if (normalized.name.toLowerCase() !== key) {
      await dbExecute(
        `INSERT INTO scryfall_cache (card_name_lower, payload_json, updated_at)
         VALUES ($1, $2, $3)
         ON CONFLICT (card_name_lower) DO UPDATE SET payload_json = $2, updated_at = $3`,
        [key, JSON.stringify(normalized), new Date().toISOString()]
      ).catch(() => {});
    }
    return normalized;
  } catch {
    return null;
  }
}

export async function fetchScryfallBatch(
  names: string[]
): Promise<Map<string, ScryfallCardMeta>> {
  const result = new Map<string, ScryfallCardMeta>();
  const uniqueNames = Array.from(
    new Set(names.map((n) => n.trim()).filter(Boolean))
  );
  if (uniqueNames.length === 0) return result;

  // 1. Check cache first
  const missing: string[] = [];
  for (const name of uniqueNames) {
    const key = name.toLowerCase();
    const rows = await dbQuery<{ payload_json: string }>(
      `SELECT payload_json FROM scryfall_cache WHERE card_name_lower = $1`,
      [key]
    );
    if (rows[0]) {
      try {
        const parsed = JSON.parse(rows[0].payload_json) as ScryfallCardMeta;
        result.set(key, parsed);
        continue;
      } catch {
        // fall through
      }
    }
    missing.push(name);
  }

  if (missing.length === 0) return result;

  // 2. Batch fetch via /cards/collection (max 75 identifiers per call)
  const chunkSize = 70;
  for (let i = 0; i < missing.length; i += chunkSize) {
    const chunk = missing.slice(i, i + chunkSize);
    try {
      const res = await fetch(`${SCRYFALL_BASE}/cards/collection`, {
        method: "POST",
        headers: {
          ...SCRYFALL_HEADERS,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          identifiers: chunk.map((name) => ({ name })),
        }),
        cache: "no-store",
      });

      if (res.ok) {
        const data = (await res.json()) as {
          data?: ScryfallRawCard[];
        };
        const normalizedList: ScryfallCardMeta[] = [];
        for (const raw of data.data ?? []) {
          const meta = normalizeScryfallCard(raw);
          normalizedList.push(meta);
          result.set(meta.name.toLowerCase(), meta);
          // Also index front face name for DFCs
          if (meta.name.includes(" // ")) {
            const front = meta.name.split(" // ")[0].toLowerCase();
            result.set(front, meta);
          }
        }
        await cacheCards(normalizedList);
      }
    } catch {
      // Continue gracefully with partial results
    }
  }

  // 3. Fallback fuzzy lookup for any unmatched names (up to 5 to avoid rate limits)
  let fuzzyAttempts = 0;
  for (const name of missing) {
    const key = name.toLowerCase();
    if (!result.has(key) && fuzzyAttempts < 5) {
      fuzzyAttempts++;
      const found = await fetchScryfallNamed(name);
      if (found) {
        result.set(key, found);
      }
    }
  }

  return result;
}

export async function fetchScryfallAutocomplete(query: string): Promise<string[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];
  try {
    const res = await fetch(
      `${SCRYFALL_BASE}/cards/autocomplete?q=${encodeURIComponent(trimmed)}`,
      { headers: SCRYFALL_HEADERS, cache: "no-store" }
    );
    if (!res.ok) return [];
    const json = (await res.json()) as { data?: string[] };
    return json.data ?? [];
  } catch {
    return [];
  }
}

export async function fetchScryfallPrints(
  cardName: string
): Promise<CustomArt[]> {
  const trimmed = cardName.trim();
  if (!trimmed) return [];
  try {
    const q = `!"${trimmed}"`;
    const url = `${SCRYFALL_BASE}/cards/search?q=${encodeURIComponent(q)}&unique=prints&order=released`;
    const res = await fetch(url, {
      headers: SCRYFALL_HEADERS,
      cache: "no-store",
    });
    if (!res.ok) return [];
    const json = (await res.json()) as { data?: ScryfallRawCard[] };
    const prints: CustomArt[] = [];
    for (const raw of json.data ?? []) {
      const meta = normalizeScryfallCard(raw);
      if (meta.imageUri) {
        prints.push({
          imageUri: meta.imageUri,
          artCropUri: meta.artCropUri ?? meta.imageUri,
          setCode: meta.setCode ?? "MTG",
          setName: meta.setName ?? "Unknown Set",
          collectorNumber: meta.collectorNumber ?? undefined,
          releasedAt: meta.releasedAt ?? undefined,
        });
      }
    }
    return prints;
  } catch {
    return [];
  }
}

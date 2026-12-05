import type { DeckCard } from "./types";

export interface ParsedDeckEntry {
  name: string;
  qty: number;
}

const IGNORED_SECTION_HEADERS = new Set([
  "deck",
  "mainboard",
  "maindeck",
  "commander",
  "commanders",
  "sideboard",
  "maybeboard",
  "companion",
  "creatures",
  "instants",
  "sorceries",
  "artifacts",
  "enchantments",
  "planeswalkers",
  "lands",
  "about",
]);

/**
 * Parses raw text decklists such as:
 *   1 Sol Ring
 *   3x Swamp
 *   1x Silent Clearing (MH1) 246 *F*
 * Deduplicates quantities case-insensitively and sorts alphabetically.
 */
export function parseRawDecklist(rawText: string): ParsedDeckEntry[] {
  const map = new Map<string, ParsedDeckEntry>();
  const lines = rawText.split(/\r?\n/);

  for (const rawLine of lines) {
    let line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith("//") || line.startsWith("#")) continue;

    // Skip section headers like "Commander:" or "Sideboard"
    const normalizedHeader = line.replace(/:$/, "").trim().toLowerCase();
    if (IGNORED_SECTION_HEADERS.has(normalizedHeader)) continue;

    // Strip leading bullets or checkboxes if pasted from a list
    line = line.replace(/^[-*•]\s+/, "").trim();

    let qty = 1;
    let cardPart = line;

    const qtyMatch = line.match(/^(\d+)\s*[xX]?\s+(.+)$/);
    if (qtyMatch) {
      qty = Math.max(1, parseInt(qtyMatch[1], 10));
      cardPart = qtyMatch[2].trim();
    }

    // Strip trailing set codes / collector numbers / foil markers: e.g. "(MH1) 246 *F*" or "[M21]"
    cardPart = cardPart
      .replace(/\s+\([A-Za-z0-9]{2,6}\)(?:\s+[A-Za-z0-9★-]+)?(?:\s+\*[A-Za-z]+\*)*$/g, "")
      .replace(/\s+\[[A-Za-z0-9]{2,6}\].*$/g, "")
      .replace(/\s+\*[A-Za-z]+\*$/g, "")
      .replace(/\s+#.*$/g, "")
      .trim();

    if (!cardPart) continue;

    const key = cardPart.toLowerCase();
    const existing = map.get(key);
    if (existing) {
      existing.qty += qty;
    } else {
      map.set(key, { name: cardPart, qty });
    }
  }

  return Array.from(map.values()).sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" })
  );
}

export type ExportMode = "all_segmented" | "unverified_only" | "verified_only";

export function formatDecklistExport(
  cards: DeckCard[],
  mode: ExportMode,
  deckName?: string,
  commanderName?: string | null
): string {
  const sorted = [...cards].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" })
  );

  if (mode === "verified_only") {
    const lines = sorted
      .filter((c) => c.checkedCount > 0)
      .map((c) => `${c.checkedCount} ${c.name}`);
    return lines.length > 0 ? lines.join("\n") : "// No verified cards yet";
  }

  if (mode === "unverified_only") {
    const lines = sorted
      .filter((c) => c.qty - c.checkedCount > 0)
      .map((c) => `${c.qty - c.checkedCount} ${c.name}`);
    return lines.length > 0 ? lines.join("\n") : "// All cards are verified!";
  }

  // all_segmented
  const verifiedLines = sorted
    .filter((c) => c.checkedCount > 0)
    .map((c) => `${c.checkedCount} ${c.name}`);
  const unverifiedLines = sorted
    .filter((c) => c.qty - c.checkedCount > 0)
    .map((c) => `${c.qty - c.checkedCount} ${c.name}`);

  const sections: string[] = [];
  if (deckName) {
    sections.push(
      `// ${deckName}${commanderName ? ` — Commander: ${commanderName}` : ""}`
    );
  }
  sections.push(
    `// === VERIFIED (${sorted.reduce((sum, c) => sum + c.checkedCount, 0)}) ===`
  );
  sections.push(verifiedLines.length > 0 ? verifiedLines.join("\n") : "// None");
  sections.push("");
  sections.push(
    `// === UNVERIFIED / MISSING (${sorted.reduce((sum, c) => sum + Math.max(0, c.qty - c.checkedCount), 0)}) ===`
  );
  sections.push(
    unverifiedLines.length > 0 ? unverifiedLines.join("\n") : "// None"
  );

  return sections.join("\n");
}

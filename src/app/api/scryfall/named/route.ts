import { NextResponse } from "next/server";
import { fetchScryfallNamed } from "@/lib/scryfall";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const name = url.searchParams.get("name") ?? url.searchParams.get("fuzzy") ?? url.searchParams.get("exact") ?? "";
  if (!name.trim()) {
    return NextResponse.json({ error: "Missing card name" }, { status: 400 });
  }
  const card = await fetchScryfallNamed(name);
  if (!card) {
    return NextResponse.json({ error: "Card not found on Scryfall" }, { status: 404 });
  }
  return NextResponse.json({ card });
}

import { NextResponse } from "next/server";
import { fetchScryfallPrints } from "@/lib/scryfall";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const name = url.searchParams.get("name") ?? "";
  if (!name.trim()) {
    return NextResponse.json({ error: "Missing card name" }, { status: 400 });
  }
  const prints = await fetchScryfallPrints(name);
  return NextResponse.json({ prints });
}

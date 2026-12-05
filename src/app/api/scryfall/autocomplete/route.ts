import { NextResponse } from "next/server";
import { fetchScryfallAutocomplete } from "@/lib/scryfall";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = url.searchParams.get("q") ?? "";
  if (q.trim().length < 2) {
    return NextResponse.json({ data: [] });
  }
  const data = await fetchScryfallAutocomplete(q);
  return NextResponse.json({ data });
}

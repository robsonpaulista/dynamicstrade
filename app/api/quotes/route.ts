import { NextRequest, NextResponse } from "next/server";
import { fetchQuotes } from "@/lib/brapi";
import { DEFAULT_WATCHLIST } from "@/lib/watchlist";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const symbolsParam = request.nextUrl.searchParams.get("symbols");
  const symbols = symbolsParam
    ? symbolsParam
        .split(",")
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean)
    : [...DEFAULT_WATCHLIST];

  const data = await fetchQuotes(symbols);
  return NextResponse.json(data, {
    headers: {
      "Cache-Control": "public, s-maxage=12, stale-while-revalidate=24",
    },
  });
}

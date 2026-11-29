import { NextRequest, NextResponse } from "next/server";
import { fetchHistory } from "@/lib/brapi";

export const dynamic = "force-dynamic";

const ALLOWED_RANGES = new Set(["5d", "1mo", "3mo", "6mo", "1y", "2y", "5y", "6y"]);
const ALLOWED_INTERVALS = new Set(["1d", "1wk", "1mo"]);

export async function GET(request: NextRequest): Promise<NextResponse> {
  const symbol = request.nextUrl.searchParams.get("symbol")?.trim().toUpperCase();
  if (!symbol) {
    return NextResponse.json(
      { error: "Parâmetro 'symbol' é obrigatório." },
      { status: 400 }
    );
  }

  const rawRange = request.nextUrl.searchParams.get("range") ?? "3mo";
  const rawInterval = request.nextUrl.searchParams.get("interval") ?? "1d";

  const range = ALLOWED_RANGES.has(rawRange) ? rawRange : "3mo";
  const interval = ALLOWED_INTERVALS.has(rawInterval) ? rawInterval : "1d";

  const data = await fetchHistory(symbol, range, interval);
  return NextResponse.json(data, {
    headers: {
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
    },
  });
}

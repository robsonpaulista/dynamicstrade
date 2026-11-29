import { NextResponse } from "next/server";
import { fetchFxRates } from "@/lib/fx";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const data = await fetchFxRates();
  return NextResponse.json(data, {
    headers: {
      "Cache-Control": "public, s-maxage=10, stale-while-revalidate=20",
    },
  });
}

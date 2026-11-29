import { NextResponse } from "next/server";
import { fetchMacroIndicators } from "@/lib/macro";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const data = await fetchMacroIndicators();
  return NextResponse.json(data, {
    headers: {
      "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=3600",
    },
  });
}

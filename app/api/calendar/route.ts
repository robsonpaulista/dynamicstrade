import { NextResponse } from "next/server";
import { fetchEconomicCalendar } from "@/lib/calendar";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const data = await fetchEconomicCalendar();
  return NextResponse.json(data, {
    headers: {
      "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=7200",
    },
  });
}

import { NextResponse } from "next/server";
import { fetchCepeaIndicators } from "@/lib/cepea";
import { fetchYahooCommodities } from "@/lib/yahoo";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const [intlData, cepea] = await Promise.all([
    fetchYahooCommodities(),
    fetchCepeaIndicators(),
  ]);

  return NextResponse.json(
    {
      ...intlData,
      cepea,
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=15, stale-while-revalidate=30",
      },
    }
  );
}

import { NextResponse } from "next/server";
import { fetchCepeaMilhoHistory } from "@/lib/cepea-history";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const data = await fetchCepeaMilhoHistory();

  if (data.status === "error") {
    return NextResponse.json(data, {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }

  return NextResponse.json(data, {
    headers: {
      // Histórico diário: muda apenas uma vez por dia útil.
      "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}

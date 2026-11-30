import { NextResponse } from "next/server";
import { fetchCepeaIndicators } from "@/lib/cepea";
import { fetchCepeaFeijaoIndicators } from "@/lib/cepea-history";
import { fetchYahooCommodities } from "@/lib/yahoo";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const [intlData, cepeaWidget, cepeaFeijao] = await Promise.all([
    fetchYahooCommodities(),
    fetchCepeaIndicators(),
    fetchCepeaFeijaoIndicators(),
  ]);

  // Prioriza Milho (id=77) e os 3 Feijões (901–903) sempre no topo da aba Mercado Brasileiro
  const milho = cepeaWidget.filter((item) => item.id === 77);
  const outrosCepea = cepeaWidget.filter((item) => item.id !== 77);

  return NextResponse.json(
    {
      ...intlData,
      cepea: [...milho, ...cepeaFeijao, ...outrosCepea],
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=15, stale-while-revalidate=30",
      },
    }
  );
}

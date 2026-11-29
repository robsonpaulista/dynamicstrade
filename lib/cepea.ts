import { getCached, getStaleCached, setCached } from "./cache";
import type { CepeaIndicator } from "./types";

const CEPEA_CACHE_KEY = "cepea:indicators";
/** Indicadores CEPEA são publicados 1x por dia; cache de 60 minutos é suficiente e respeitoso. */
const CEPEA_TTL_MS = 60 * 60 * 1000;

interface CepeaIndicatorConfig {
  id: number;
  relatedSymbol?: string;
}

const CEPEA_CONFIGS: readonly CepeaIndicatorConfig[] = [
  { id: 92, relatedSymbol: "ZS=F" }, // Soja Paranaguá
  { id: 12, relatedSymbol: "ZS=F" }, // Soja - PR
  { id: 77, relatedSymbol: "ZC=F" }, // Milho
  { id: 23, relatedSymbol: "KC=F" }, // Café Arábica
  { id: 2, relatedSymbol: "LE=F" }, // Boi Gordo
  { id: 53, relatedSymbol: "SB=F" }, // Açúcar - SP
  { id: 54, relatedSymbol: "CT=F" }, // Algodão
  { id: 178, relatedSymbol: "ZW=F" }, // Trigo - PR
  { id: 103, relatedSymbol: "BZ=F" }, // Etanol Hidratado - SP
] as const;

function parsePtBrNumber(raw: string): number {
  const normalized = raw.trim().replace(/\./g, "").replace(",", ".");
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}

function parseCepeaWidgetHtml(scriptBody: string): CepeaIndicator[] {
  const tbodyMatch = scriptBody.match(/<tbody>([\s\S]*?)<\/tbody>/i);
  if (!tbodyMatch?.[1]) return [];

  const rows = [...tbodyMatch[1].matchAll(/<tr>([\s\S]*?)<\/tr>/gi)];
  const results: CepeaIndicator[] = [];

  for (let i = 0; i < rows.length; i += 1) {
    const rowHtml = rows[i]?.[1] ?? "";
    const cells = [...rowHtml.matchAll(/<td>([\s\S]*?)<\/td>/gi)].map(
      (m) => m[1] ?? ""
    );
    if (cells.length < 3) continue;

    const date = (cells[0] ?? "").replace(/<[^>]+>/g, "").trim();
    const nameMatch = (cells[1] ?? "").match(
      /<span class="maior">([\s\S]*?)<\/span>/i
    );
    const unitMatch = (cells[1] ?? "").match(
      /<span class="unidade">([\s\S]*?)<\/span>/i
    );
    const valueMatch = (cells[2] ?? "").match(
      /^(.*?)<span class="maior">([\s\S]*?)<\/span>/i
    );

    const name = (nameMatch?.[1] ?? "").trim();
    const unit = (unitMatch?.[1] ?? "").trim();
    const currencySymbol = (valueMatch?.[1] ?? "R$")
      .replace(/<[^>]+>/g, "")
      .trim();
    const value = parsePtBrNumber(valueMatch?.[2] ?? "0");

    if (!name || value <= 0) continue;

    const cfg = CEPEA_CONFIGS[i];
    const valueBrl = currencySymbol.includes("¢")
      ? Number((value / 100).toFixed(4))
      : value;

    results.push({
      id: cfg?.id ?? i + 1,
      name,
      unit,
      currencySymbol: currencySymbol || "R$",
      value,
      valueBrl,
      date,
      relatedSymbol: cfg?.relatedSymbol,
    });
  }

  return results;
}

export async function fetchCepeaIndicators(): Promise<CepeaIndicator[]> {
  const cached = getCached<CepeaIndicator[]>(CEPEA_CACHE_KEY);
  if (cached) return cached;

  try {
    const query = CEPEA_CONFIGS.map((c) => `id_indicador[]=${c.id}`).join("&");
    const url = `https://www.cepea.org.br/br/widgetproduto.js.php?${query}`;

    const response = await fetch(url, {
      cache: "no-store",
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; DynamicsTrade/1.0)",
      },
      signal: AbortSignal.timeout(8_000),
    });

    if (!response.ok) {
      throw new Error(`CEPEA retornou HTTP ${response.status}`);
    }

    const text = await response.text();
    const indicators = parseCepeaWidgetHtml(text);

    if (indicators.length === 0) {
      throw new Error("Nenhum indicador encontrado no retorno do CEPEA");
    }

    setCached(CEPEA_CACHE_KEY, indicators, CEPEA_TTL_MS);
    return indicators;
  } catch {
    const stale = getStaleCached<CepeaIndicator[]>(CEPEA_CACHE_KEY);
    return stale ?? [];
  }
}

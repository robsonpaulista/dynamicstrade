import { COMMODITIES_CATALOG } from "./watchlist";

export interface CommodityBrUnitSpec {
  symbol: string;
  /** Rótulo curto da unidade comercial brasileira (ex.: "sc 60 kg", "@ 15 kg", "barril"). */
  brUnit: string;
  /** Fator multiplicador aplicado sobre o preço em US$ (já fora de centavos) para obter 1 unidade BR. */
  usdToBrUnitFactor: number;
  /** Descrição da conversão para tooltip / auditoria. */
  conversionNote: string;
}

const BR_UNIT_MAP: Record<string, CommodityBrUnitSpec> = {
  "ZS=F": {
    symbol: "ZS=F",
    brUnit: "sc 60 kg",
    usdToBrUnitFactor: 2.20462262, // 60 kg / 27,2155 kg por bushel de soja
    conversionNote: "1 saca 60 kg = 2,2046 bushels de soja",
  },
  "ZC=F": {
    symbol: "ZC=F",
    brUnit: "sc 60 kg",
    usdToBrUnitFactor: 2.362095, // 60 kg / 25,4012 kg por bushel de milho
    conversionNote: "1 saca 60 kg = 2,3621 bushels de milho",
  },
  "ZW=F": {
    symbol: "ZW=F",
    brUnit: "sc 60 kg",
    usdToBrUnitFactor: 2.20462262, // 60 kg / 27,2155 kg por bushel de trigo
    conversionNote: "1 saca 60 kg = 2,2046 bushels de trigo",
  },
  "KC=F": {
    symbol: "KC=F",
    brUnit: "sc 60 kg",
    usdToBrUnitFactor: 132.277357, // 60 kg em libras-peso
    conversionNote: "1 saca 60 kg = 132,28 libras-peso",
  },
  "SB=F": {
    symbol: "SB=F",
    brUnit: "sc 50 kg",
    usdToBrUnitFactor: 110.231131, // 50 kg em libras-peso
    conversionNote: "1 saca 50 kg = 110,23 libras-peso",
  },
  "CT=F": {
    symbol: "CT=F",
    brUnit: "@ 15 kg",
    usdToBrUnitFactor: 33.069339, // 15 kg em libras-peso
    conversionNote: "1 arroba (15 kg) = 33,07 libras-peso",
  },
  "LE=F": {
    symbol: "LE=F",
    brUnit: "@ 15 kg",
    usdToBrUnitFactor: 33.069339, // 15 kg em libras-peso
    conversionNote: "1 arroba (15 kg) = 33,07 libras-peso",
  },
  "CC=F": {
    symbol: "CC=F",
    brUnit: "ton",
    usdToBrUnitFactor: 1,
    conversionNote: "Cotado em US$/tonelada métrica",
  },
  "HG=F": {
    symbol: "HG=F",
    brUnit: "kg",
    usdToBrUnitFactor: 2.20462262, // 1 kg em libras-peso
    conversionNote: "1 kg = 2,2046 libras-peso",
  },
  "GC=F": {
    symbol: "GC=F",
    brUnit: "grama",
    usdToBrUnitFactor: 1 / 31.1034768, // 1 onça troy = 31,1035 g
    conversionNote: "1 onça troy = 31,1035 gramas",
  },
  "SI=F": {
    symbol: "SI=F",
    brUnit: "grama",
    usdToBrUnitFactor: 1 / 31.1034768,
    conversionNote: "1 onça troy = 31,1035 gramas",
  },
  "BZ=F": {
    symbol: "BZ=F",
    brUnit: "barril",
    usdToBrUnitFactor: 1,
    conversionNote: "Cotado em US$/barril",
  },
  "CL=F": {
    symbol: "CL=F",
    brUnit: "barril",
    usdToBrUnitFactor: 1,
    conversionNote: "Cotado em US$/barril",
  },
  "NG=F": {
    symbol: "NG=F",
    brUnit: "MMBtu",
    usdToBrUnitFactor: 1,
    conversionNote: "Cotado em US$/MMBtu",
  },
};

export function getCommodityBrUnit(symbol: string): CommodityBrUnitSpec | null {
  return BR_UNIT_MAP[symbol.trim().toUpperCase()] ?? null;
}

/**
 * Converte uma cotação internacional (já em US$, fora de centavos) para
 * reais na unidade comercial brasileira correspondente.
 */
export function convertUsdToBrUnit(
  symbol: string,
  priceUsd: number,
  usdBrl: number
): { valueBrl: number; brUnit: string; conversionNote: string } | null {
  if (!Number.isFinite(priceUsd) || priceUsd <= 0 || !Number.isFinite(usdBrl) || usdBrl <= 0) {
    return null;
  }
  const spec = getCommodityBrUnit(symbol);
  if (!spec) {
    return {
      valueBrl: Number((priceUsd * usdBrl).toFixed(2)),
      brUnit: "unid.",
      conversionNote: "Conversão direta pelo USD/BRL",
    };
  }
  return {
    valueBrl: Number((priceUsd * spec.usdToBrUnitFactor * usdBrl).toFixed(2)),
    brUnit: spec.brUnit,
    conversionNote: spec.conversionNote,
  };
}

/**
 * Retorna o fator total aplicado sobre os candles históricos de `/api/history`
 * para convertê-los para US$ por unidade comercial brasileira (antes de multiplicar pelo USD/BRL).
 * Nota: contratos cotados em USc (KC=F, SB=F, CT=F, LE=F) vêm em centavos no histórico,
 * então precisam multiplicar por `toUsdFactor` (0.01) além do fator de unidade BR.
 */
export function getHistoryToBrUnitUsdFactor(symbol: string): number {
  const upper = symbol.trim().toUpperCase();
  const spec = getCommodityBrUnit(upper);
  const unitFactor = spec?.usdToBrUnitFactor ?? 1;
  const catalogDef = COMMODITIES_CATALOG.find(
    (c) => c.symbol.toUpperCase() === upper
  );
  const centsFactor =
    catalogDef && catalogDef.currency === "USc" ? catalogDef.toUsdFactor : 1;
  return unitFactor * centsFactor;
}

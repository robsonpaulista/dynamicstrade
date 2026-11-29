import { formatBrasiliaTime, formatFx, formatPercent } from "./format";
import type {
  ApiResponseMeta,
  CommodityQuote,
  DataFreshness,
  DataStatus,
  FxRate,
  IndexQuote,
  StockQuote,
} from "./types";

export type RadarCoverage = "complete" | "partial" | "unavailable";

export interface RadarBadge {
  label: string;
  status: DataStatus;
  detail: string;
}

export interface RadarAnalysis {
  coverage: RadarCoverage;
  freshness: DataFreshness;
  badge: RadarBadge;
  /** Horário efetivo mais recente dentre as cotações usadas na análise. */
  quotesRefAt: string | null;
  /** Horário em que a síntese foi gerada. */
  generatedAt: string;
  panorama: string;
  fxImpact: string;
  commoditiesText: string;
  attention: string;
}

export interface RadarInput {
  fxRates: FxRate[];
  indices: IndexQuote[];
  commodities: CommodityQuote[];
  quotes: StockQuote[];
  generatedAt?: string;
  fxMeta?: ApiResponseMeta | null;
  quotesMeta?: ApiResponseMeta | null;
  commoditiesMeta?: ApiResponseMeta | null;
}

function getLatestIso(timestamps: (string | undefined | null)[]): string | null {
  let latestMs = -Infinity;
  let latestIso: string | null = null;
  for (const ts of timestamps) {
    if (!ts) continue;
    const ms = new Date(ts).getTime();
    if (!Number.isNaN(ms) && ms > latestMs) {
      latestMs = ms;
      latestIso = ts;
    }
  }
  return latestIso;
}

function deriveRadarFreshness(
  statuses: DataStatus[],
  metas: (ApiResponseMeta | null | undefined)[]
): DataFreshness {
  const valid = statuses.filter((s) => s !== "unavailable");
  if (valid.length === 0) return "unknown";
  if (
    valid.some((s) => s === "cache") ||
    metas.some((m) => m?.freshness === "stale")
  ) {
    return "stale";
  }
  if (valid.some((s) => s === "delayed" || s === "live")) {
    return "delayed";
  }
  if (valid.every((s) => s === "close")) {
    return "closing";
  }
  return "unknown";
}

function buildBadge(
  coverage: RadarCoverage,
  freshness: DataFreshness,
  missingPillars: string[]
): RadarBadge {
  if (coverage === "unavailable") {
    return {
      label: "Dados indisponíveis",
      status: "unavailable",
      detail: "Nenhuma fonte retornou cotações válidas para gerar a síntese.",
    };
  }
  if (coverage === "partial") {
    return {
      label: "Cobertura parcial",
      status: "delayed",
      detail: `Análise gerada sem todos os indicadores (${missingPillars.join(", ")} indisponível).`,
    };
  }
  if (freshness === "stale") {
    return {
      label: "Base em cache",
      status: "cache",
      detail:
        "Uma ou mais fontes estão em cache; conclusões refletem as últimas cotações guardadas.",
    };
  }
  if (freshness === "closing") {
    return {
      label: "Base de fechamento",
      status: "close",
      detail: "Análise baseada nos últimos preços de fechamento disponíveis.",
    };
  }
  return {
    label: "Síntese · atraso ~15m",
    status: "delayed",
    detail:
      "Leitura baseada nas últimas cotações disponíveis das fontes (sem garantia de tempo real).",
  };
}

/**
 * Gera a síntese do Radar de Mercado respeitando disponibilidade e atualidade.
 * Nunca produz conclusões de "estabilidade" ou "alta/queda" quando o dado está ausente.
 */
export function buildRadarAnalysis(input: RadarInput): RadarAnalysis {
  const {
    fxRates,
    indices,
    commodities,
    quotes,
    generatedAt = new Date().toISOString(),
    fxMeta,
    quotesMeta,
    commoditiesMeta,
  } = input;

  const usd = fxRates.find(
    (r) => r.code === "USD-BRL" && r.status !== "unavailable" && r.bid > 0
  );
  const ibov = indices.find(
    (i) => i.symbol === "^BVSP" && i.status !== "unavailable" && i.price > 0
  );
  const sp500 = indices.find(
    (i) => i.symbol === "^GSPC" && i.status !== "unavailable" && i.price > 0
  );
  const brent = commodities.find(
    (c) => c.symbol === "BZ=F" && c.status !== "unavailable" && c.price > 0
  );
  const soja = commodities.find(
    (c) => c.symbol === "ZS=F" && c.status !== "unavailable" && c.price > 0
  );
  const milho = commodities.find(
    (c) => c.symbol === "ZC=F" && c.status !== "unavailable" && c.price > 0
  );
  const validQuotes = quotes.filter(
    (q) => q.status !== "unavailable" && q.price > 0
  );

  const missingPillars: string[] = [];
  if (!usd) missingPillars.push("câmbio");
  if (!ibov && !sp500) missingPillars.push("índices");
  if (!brent && !soja && !milho) missingPillars.push("commodities");
  if (validQuotes.length === 0) missingPillars.push("ações");

  const hasPartialMeta =
    fxMeta?.status === "partial" ||
    quotesMeta?.status === "partial" ||
    commoditiesMeta?.status === "partial";

  const availableCount =
    (usd ? 1 : 0) +
    (ibov ? 1 : 0) +
    (sp500 ? 1 : 0) +
    (brent || soja || milho ? 1 : 0) +
    (validQuotes.length > 0 ? 1 : 0);

  const coverage: RadarCoverage =
    availableCount === 0
      ? "unavailable"
      : missingPillars.length > 0 || hasPartialMeta
        ? "partial"
        : "complete";

  const usedStatuses: DataStatus[] = [
    ...(usd ? [usd.status] : []),
    ...(ibov ? [ibov.status] : []),
    ...(sp500 ? [sp500.status] : []),
    ...(brent ? [brent.status] : []),
    ...(soja ? [soja.status] : []),
    ...(milho ? [milho.status] : []),
    ...validQuotes.map((q) => q.status),
  ];

  const freshness = deriveRadarFreshness(usedStatuses, [
    fxMeta,
    quotesMeta,
    commoditiesMeta,
  ]);

  const quotesRefAt = getLatestIso([
    usd?.timestamp,
    ibov?.updatedAt,
    sp500?.updatedAt,
    brent?.updatedAt,
    soja?.updatedAt,
    milho?.updatedAt,
    ...validQuotes.map((q) => q.updatedAt),
  ]);

  const badge = buildBadge(coverage, freshness, missingPillars);

  // 1. Panorama do dia (somente com o que está efetivamente disponível)
  const panoramaParts: string[] = [];
  if (usd) {
    if (usd.changePercent <= -0.3) {
      panoramaParts.push(`Dólar em queda (${formatPercent(usd.changePercent)})`);
    } else if (usd.changePercent >= 0.3) {
      panoramaParts.push(`Dólar em alta (${formatPercent(usd.changePercent)})`);
    } else {
      panoramaParts.push(
        `Dólar próximo da estabilidade (${formatPercent(usd.changePercent)})`
      );
    }
  }
  if (sp500) {
    if (sp500.changePercent >= 0.25) {
      panoramaParts.push(
        `S&P 500 avança (${formatPercent(sp500.changePercent)})`
      );
    } else if (sp500.changePercent <= -0.25) {
      panoramaParts.push(
        `S&P 500 recua (${formatPercent(sp500.changePercent)})`
      );
    } else {
      panoramaParts.push(
        `S&P 500 estável (${formatPercent(sp500.changePercent)})`
      );
    }
  }
  if (ibov) {
    if (ibov.changePercent >= 0.25) {
      panoramaParts.push(
        `Ibovespa em alta (${formatPercent(ibov.changePercent)})`
      );
    } else if (ibov.changePercent <= -0.25) {
      panoramaParts.push(
        `Ibovespa em queda (${formatPercent(ibov.changePercent)})`
      );
    } else if (ibov.changePercent < -0.05) {
      panoramaParts.push(
        `Ibovespa em leve queda (${formatPercent(ibov.changePercent)})`
      );
    } else if (ibov.changePercent > 0.05) {
      panoramaParts.push(
        `Ibovespa em leve alta (${formatPercent(ibov.changePercent)})`
      );
    } else {
      panoramaParts.push(
        `Ibovespa estável (${formatPercent(ibov.changePercent)})`
      );
    }
  }

  let stockNote = "";
  if (validQuotes.length >= 2) {
    const sorted = [...validQuotes].sort((a, b) => b.changeDay - a.changeDay);
    const topGainer = sorted[0]!;
    const topLoser = sorted[sorted.length - 1]!;
    stockNote = ` Destaque em ${topGainer.symbol} (${formatPercent(topGainer.changeDay)}) e pressão em ${topLoser.symbol} (${formatPercent(topLoser.changeDay)}).`;
  }

  let panorama: string;
  if (panoramaParts.length === 0 && !stockNote) {
    panorama =
      "Dados insuficientes para compor o panorama do dia neste momento.";
  } else {
    const qualifier =
      freshness === "stale"
        ? " Leitura baseada em cotações em cache."
        : freshness === "closing"
          ? " Análise baseada no último fechamento disponível."
          : coverage === "partial"
            ? " Análise baseada nas últimas cotações disponíveis."
            : "";
    panorama = `${panoramaParts.join(". ")}${panoramaParts.length > 0 ? "." : ""}${stockNote}${qualifier}`.trim();
  }

  // 2. Impacto cambial
  let fxImpact: string;
  if (!usd) {
    fxImpact =
      "Dólar comercial indisponível no momento; leitura de impacto cambial suspensa.";
  } else {
    const refNote =
      usd.status === "cache"
        ? " (referência em cache)"
        : usd.status === "close"
          ? " (último fechamento)"
          : "";
    if (usd.changePercent < -0.25) {
      fxImpact = `Com USD/BRL a R$ ${formatFx(usd.bid)}${refNote}, o alívio cambial reduz o custo estimado em reais de importações e insumos dolarizados.`;
    } else if (usd.changePercent > 0.25) {
      fxImpact = `Com USD/BRL a R$ ${formatFx(usd.bid)}${refNote}, a valorização do dólar pressiona custos de aquisição em reais e favorece receitas de exportação.`;
    } else {
      fxImpact = `USD/BRL a R$ ${formatFx(usd.bid)}${refNote}, mantendo custos dolarizados em linha com a referência recente.`;
    }
  }

  // 3. Commodities
  const commParts: string[] = [];
  if (brent) commParts.push(`Brent ${formatPercent(brent.changeDay)}`);
  if (soja) commParts.push(`Soja ${formatPercent(soja.changeDay)}`);
  if (milho) commParts.push(`Milho ${formatPercent(milho.changeDay)}`);

  let commoditiesText: string;
  if (commParts.length === 0) {
    commoditiesText =
      "Dados insuficientes para uma análise completa do setor neste momento.";
  } else if (commParts.length < 3) {
    commoditiesText = `Cobertura parcial (${commParts.join(" · ")}). Parte dos contratos de referência não retornou cotação.`;
  } else {
    const commQualifier =
      [brent, soja, milho].some((c) => c?.status === "cache")
        ? " (parte dos preços em cache)"
        : "";
    commoditiesText = `Movimentação internacional${commQualifier}: ${commParts.join(" · ")}. Acompanhe energia e grãos para antecipar repasses nos custos de compra.`;
  }

  // 4. Pontos de atenção
  const baseAttention =
    "Monitorar decisões de juros (Copom/Fed), dados de inflação, estoques de petróleo e relatórios de safra agrícola.";
  let attention = baseAttention;
  if (coverage === "unavailable") {
    attention =
      "Fontes de mercado indisponíveis no momento. Aguarde a retomada das cotações antes de tomar decisões baseadas no painel.";
  } else if (freshness === "stale") {
    const refTime = quotesRefAt ? ` (${formatBrasiliaTime(quotesRefAt)} BRT)` : "";
    attention = `Parte dos dados exibidos está em cache${refTime}. ${baseAttention}`;
  } else if (coverage === "partial") {
    attention = `Cobertura parcial (${missingPillars.length > 0 ? `sem ${missingPillars.join(", ")}` : "alguns símbolos ausentes"}). ${baseAttention}`;
  }

  return {
    coverage,
    freshness,
    badge,
    quotesRefAt,
    generatedAt,
    panorama,
    fxImpact,
    commoditiesText,
    attention,
  };
}

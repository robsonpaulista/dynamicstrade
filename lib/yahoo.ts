import YahooFinance from "yahoo-finance2";
import { getCached, getStaleCached, setCached } from "./cache";
import {
  deriveFreshness,
  getYahooStatus,
  resolveQueryStatus,
} from "./status";
import type {
  CandlePoint,
  CommoditiesResponse,
  CommodityQuote,
  HistoryResponse,
  IndexQuote,
  QuotesResponse,
  StockQuote,
} from "./types";
import { COMMODITIES_CATALOG, INDICES_CATALOG } from "./watchlist";

const yahooFinance = new YahooFinance({
  suppressNotices: ["yahooSurvey", "ripHistorical"],
});

const PERF_TTL_MS = 30 * 60 * 1000;
const HISTORY_TTL_MS = 5 * 60 * 1000;
const COMMODITIES_TTL_MS = 15_000;

interface PeriodPerformance {
  changeWeek: number | null;
  changeMonth: number | null;
  changeYear: number | null;
}

export function toYahooSymbol(symbol: string): string {
  const clean = symbol.trim().toUpperCase();
  if (clean.startsWith("^") || clean.includes(".") || clean.includes("=")) {
    return clean;
  }
  return `${clean}.SA`;
}

function fromYahooSymbol(yahooSymbol: string): string {
  return yahooSymbol.toUpperCase().replace(/\.SA$/, "");
}

function formatDateYMD(date: Date): string {
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(date.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function getPeriod1ForRange(range: string): Date {
  const now = new Date();
  const d = new Date(now);
  switch (range) {
    case "5d":
      d.setDate(d.getDate() - 8);
      break;
    case "1mo":
      d.setMonth(d.getMonth() - 1);
      break;
    case "6mo":
      d.setMonth(d.getMonth() - 6);
      break;
    case "1y":
      d.setFullYear(d.getFullYear() - 1);
      break;
    case "2y":
      d.setFullYear(d.getFullYear() - 2);
      break;
    case "5y":
      d.setFullYear(d.getFullYear() - 5);
      break;
    case "6y":
      // 5 anos completos anteriores + ano corrente (a partir de 1º de janeiro)
      return new Date(Date.UTC(now.getUTCFullYear() - 5, 0, 1));
    case "3mo":
    default:
      d.setMonth(d.getMonth() - 3);
      break;
  }
  return d;
}

function computeReturn(
  currentPrice: number,
  referencePrice: number | null
): number | null {
  if (!referencePrice || referencePrice <= 0 || currentPrice <= 0) {
    return null;
  }
  return Number(
    (((currentPrice - referencePrice) / referencePrice) * 100).toFixed(2)
  );
}

function findCloseDaysAgo(
  points: { date: Date; close: number }[],
  daysAgo: number
): number | null {
  if (points.length === 0) return null;
  const targetTime = Date.now() - daysAgo * 24 * 60 * 60 * 1000;
  let candidate: { date: Date; close: number } | null = null;
  for (const pt of points) {
    if (pt.date.getTime() <= targetTime) {
      candidate = pt;
    } else {
      break;
    }
  }
  return candidate ? candidate.close : points[0]?.close ?? null;
}

/**
 * Sinaliza (sem alterar) barras com comportamento suspeito:
 * - spike isolado: fecha >35% fora dos vizinhos, que estão próximos entre si;
 * - pavio desproporcional: máxima/mínima >25% fora do corpo.
 * O valor original de OHLC é sempre preservado; a decisão de confiar fica com o usuário.
 */
export function flagAnomalies(candles: CandlePoint[]): CandlePoint[] {
  return candles.map((curr, i) => {
    const prev = candles[i - 1];
    const next = candles[i + 1];

    let isSpike = false;
    if (prev && next) {
      const ratioPrev = curr.close / prev.close;
      const ratioNext = curr.close / next.close;
      const neighborsRatio = next.close / prev.close;
      isSpike =
        (ratioPrev > 1.35 || ratioPrev < 0.65) &&
        (ratioNext > 1.35 || ratioNext < 0.65) &&
        neighborsRatio > 0.8 &&
        neighborsRatio < 1.25;
    }

    const maxBody = Math.max(curr.open, curr.close);
    const minBody = Math.min(curr.open, curr.close);
    const wickOutlier = curr.high > maxBody * 1.25 || curr.low < minBody * 0.75;

    return isSpike || wickOutlier ? { ...curr, anomaly: true } : curr;
  });
}

async function fetchSymbolPerformance(
  symbol: string,
  currentPrice: number,
  priceFactor = 1
): Promise<PeriodPerformance> {
  const cacheKey = `yahoo:perf:${symbol}`;
  const cached = getCached<PeriodPerformance>(cacheKey);
  if (cached) return cached;

  try {
    const period1 = new Date();
    period1.setFullYear(period1.getFullYear() - 1);
    period1.setDate(period1.getDate() - 7);

    const chart = await yahooFinance.chart(toYahooSymbol(symbol), {
      period1,
      interval: "1d",
    });

    const points = (chart.quotes ?? [])
      .filter(
        (q): q is typeof q & { date: Date; close: number } =>
          q.date instanceof Date &&
          typeof q.close === "number" &&
          q.close > 0
      )
      .map((q) => ({ date: q.date, close: q.close * priceFactor }))
      .sort((a, b) => a.date.getTime() - b.date.getTime());

    const perf: PeriodPerformance = {
      changeWeek: computeReturn(currentPrice, findCloseDaysAgo(points, 7)),
      changeMonth: computeReturn(currentPrice, findCloseDaysAgo(points, 30)),
      changeYear: computeReturn(currentPrice, findCloseDaysAgo(points, 365)),
    };

    setCached(cacheKey, perf, PERF_TTL_MS);
    return perf;
  } catch {
    return { changeWeek: null, changeMonth: null, changeYear: null };
  }
}

export async function fetchYahooQuotes(
  symbols: string[]
): Promise<QuotesResponse> {
  const indexYahooSymbols = INDICES_CATALOG.map((idx) =>
    toYahooSymbol(idx.symbol)
  );
  const stockYahooSymbols = symbols.map(toYahooSymbol);
  const allYahooSymbols = Array.from(
    new Set([...stockYahooSymbols, ...indexYahooSymbols])
  );

  const rawQuotes = await yahooFinance.quote(allYahooSymbols);
  const list = Array.isArray(rawQuotes) ? rawQuotes : [rawQuotes];
  const now = new Date().toISOString();

  const indexMap = new Map(
    INDICES_CATALOG.map((idx) => [toYahooSymbol(idx.symbol), idx])
  );
  const stockSet = new Set(stockYahooSymbols);

  const indices: IndexQuote[] = [];
  const baseStocks: StockQuote[] = [];

  for (const item of list) {
    if (!item || !item.symbol) continue;
    const rawSym = item.symbol.toUpperCase();
    const price = item.regularMarketPrice ?? 0;
    if (price <= 0) continue;

    const changeDay = item.regularMarketChangePercent ?? 0;
    const updatedAt =
      item.regularMarketTime instanceof Date
        ? item.regularMarketTime.toISOString()
        : now;
    const status = getYahooStatus(item.marketState);

    const indexDef = indexMap.get(rawSym);
    if (indexDef) {
      indices.push({
        symbol: indexDef.symbol,
        label: indexDef.label,
        name: indexDef.name,
        region: indexDef.region,
        price,
        changePercent: changeDay,
        updatedAt,
        status,
      });
    }

    if (stockSet.has(rawSym)) {
      const sessionVolume = item.regularMarketVolume ?? 0;
      const avgVolume =
        item.averageDailyVolume10Day ?? item.averageDailyVolume3Month ?? 0;
      const effectiveVolume = sessionVolume > 0 ? sessionVolume : avgVolume;

      baseStocks.push({
        symbol: fromYahooSymbol(rawSym),
        shortName: item.shortName ?? item.longName ?? fromYahooSymbol(rawSym),
        price,
        changeDay,
        changeWeek: null,
        changeMonth: null,
        changeYear: null,
        volume: effectiveVolume,
        volumeIsAverage: sessionVolume === 0 && avgVolume > 0,
        high: item.regularMarketDayHigh ?? price,
        low: item.regularMarketDayLow ?? price,
        previousClose: item.regularMarketPreviousClose ?? 0,
        marketCap: item.marketCap,
        updatedAt,
        status,
      });
    }
  }

  const enrichedQuotes = await Promise.all(
    baseStocks.map(async (stock) => {
      const perf = await fetchSymbolPerformance(stock.symbol, stock.price);
      return {
        ...stock,
        changeWeek: perf.changeWeek,
        changeMonth: perf.changeMonth,
        changeYear: perf.changeYear,
      };
    })
  );

  const orderedIndices = INDICES_CATALOG.map((def) =>
    indices.find((i) => i.symbol === def.symbol)
  ).filter((i): i is IndexQuote => Boolean(i));

  if (enrichedQuotes.length === 0 && orderedIndices.length === 0) {
    throw new Error("Yahoo Finance não retornou cotações válidas");
  }

  const requested = symbols.length;
  const received = enrichedQuotes.length;
  const missing = Math.max(0, requested - received);
  // Nunca marcar consulta de ações como "success" apenas porque os índices vieram.
  const status = resolveQueryStatus(requested, received);
  const freshness = deriveFreshness(
    [
      ...enrichedQuotes.map((q) => q.status),
      ...orderedIndices.map((i) => i.status),
    ],
    false
  );

  let warning: string | undefined;
  if (requested > 0 && received === 0) {
    warning = `Nenhuma das ${requested} ações solicitadas retornou cotação válida.`;
  } else if (missing > 0) {
    const receivedSet = new Set(enrichedQuotes.map((q) => q.symbol.toUpperCase()));
    const missingSymbols = symbols.filter((s) => !receivedSet.has(s.toUpperCase()));
    const missingLabel =
      missingSymbols.length > 0 ? `: ${missingSymbols.join(", ")}` : "";
    warning = `Cotações parciais: ${received} de ${requested} ações recebidas (${missing} ausentes${missingLabel}).`;
  }

  return {
    quotes: enrichedQuotes,
    indices: orderedIndices,
    updatedAt: now,
    source: received > 0 || orderedIndices.length > 0 ? "yahoo" : "unavailable",
    status,
    freshness,
    fromCache: false,
    requested,
    received,
    missing,
    warning,
  };
}

export async function fetchYahooCommodities(): Promise<CommoditiesResponse> {
  const cacheKey = "yahoo:commodities";
  const cached = getCached<CommoditiesResponse>(cacheKey);
  if (cached) {
    return { ...cached, fromCache: true };
  }

  const requested = COMMODITIES_CATALOG.length;

  try {
    const symbols = COMMODITIES_CATALOG.map((c) => c.symbol);
    const settled = await Promise.allSettled(
      symbols.map((sym) =>
        yahooFinance.quote(sym, {}, { validateResult: false })
      )
    );
    const list = settled
      .filter(
        (
          res
        ): res is PromiseFulfilledResult<
          Awaited<ReturnType<typeof yahooFinance.quote>>
        > => res.status === "fulfilled" && Boolean(res.value)
      )
      .map((res) => res.value);
    const now = new Date().toISOString();

    const rawMap = new Map(
      list
        .filter((item): item is NonNullable<typeof item> & { symbol: string } =>
          Boolean(item?.symbol)
        )
        .map((item) => [item.symbol.toUpperCase(), item])
    );

    const commodities: CommodityQuote[] = await Promise.all(
      COMMODITIES_CATALOG.map(async (def) => {
        const item = rawMap.get(def.symbol.toUpperCase());
        const rawPrice = item?.regularMarketPrice ?? 0;
        const priceUsd = Number((rawPrice * def.toUsdFactor).toFixed(2));
        const displayPrice =
          def.currency === "USc" ? Number(rawPrice.toFixed(2)) : priceUsd;
        const changeDay = item?.regularMarketChangePercent ?? 0;
        const updatedAt =
          item?.regularMarketTime instanceof Date
            ? item.regularMarketTime.toISOString()
            : now;

        const perf =
          rawPrice > 0
            ? await fetchSymbolPerformance(
                def.symbol,
                priceUsd,
                def.toUsdFactor
              )
            : { changeWeek: null, changeMonth: null, changeYear: null };

        return {
          symbol: def.symbol,
          displayCode: def.displayCode,
          name: def.name,
          unit: def.unit,
          exchange: def.exchange,
          currency: def.currency,
          price: displayPrice,
          priceUsd,
          changeDay,
          changeWeek: perf.changeWeek,
          changeMonth: perf.changeMonth,
          changeYear: perf.changeYear,
          updatedAt,
          status: getYahooStatus(item?.marketState),
        };
      })
    );

    const validCommodities = commodities.filter((c) => c.price > 0);
    if (validCommodities.length === 0) {
      throw new Error("Yahoo Finance não retornou cotações de commodities");
    }

    const received = validCommodities.length;
    const missing = Math.max(0, requested - received);
    const status = resolveQueryStatus(requested, received);
    const freshness = deriveFreshness(validCommodities.map((c) => c.status));

    const result: CommoditiesResponse = {
      commodities: validCommodities,
      cepea: [],
      updatedAt: now,
      source: "yahoo",
      status,
      freshness,
      fromCache: false,
      requested,
      received,
      missing,
      warning:
        missing > 0
          ? `Commodities parciais: ${received} de ${requested} contratos recebidos.`
          : undefined,
    };

    setCached(cacheKey, result, COMMODITIES_TTL_MS);
    return result;
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Erro ao consultar commodities";
    const stale = getStaleCached<CommoditiesResponse>(cacheKey);

    if (stale && stale.commodities.length > 0) {
      const received = stale.commodities.length;
      const missing = Math.max(0, requested - received);
      return {
        ...stale,
        commodities: stale.commodities.map((c) => ({
          ...c,
          status: "cache" as const,
        })),
        status: resolveQueryStatus(requested, received),
        freshness: "stale",
        fromCache: true,
        requested,
        received,
        missing,
        warning: `Commodities em cache desde ${stale.updatedAt} (${message})`,
      };
    }

    return {
      commodities: [],
      cepea: [],
      updatedAt: new Date().toISOString(),
      source: "unavailable",
      status: "error",
      freshness: "unknown",
      fromCache: false,
      requested,
      received: 0,
      missing: requested,
      warning: `Commodities indisponíveis (${message})`,
    };
  }
}

export async function fetchYahooHistory(
  symbol: string,
  range = "3mo",
  interval: "1d" | "1wk" | "1mo" = "1d"
): Promise<HistoryResponse> {
  const cleanSymbol = symbol.trim().toUpperCase();
  const effectiveInterval: "1d" | "1wk" | "1mo" =
    range === "5y" || range === "6y" ? "1wk" : interval;
  const cacheKey = `yahoo:history:${cleanSymbol}:${range}:${effectiveInterval}`;
  const cached = getCached<HistoryResponse>(cacheKey);
  if (cached) {
    return { ...cached, fromCache: true };
  }

  // Conversão de unidade para contratos cotados em centavos (ex.: soja em ¢/bushel -> US$/bushel).
  // Não altera a forma da série, apenas a escala para exibir na unidade documentada.
  const commodityDef = COMMODITIES_CATALOG.find(
    (c) => c.symbol.toUpperCase() === cleanSymbol
  );
  const priceFactor =
    commodityDef && commodityDef.currency === "USD"
      ? commodityDef.toUsdFactor
      : 1;

  const chart = await yahooFinance.chart(toYahooSymbol(cleanSymbol), {
    period1: getPeriod1ForRange(range),
    interval: effectiveInterval,
  });

  const decimals = cleanSymbol.includes("=X") ? 4 : 2;
  const rawCandles: CandlePoint[] = (chart.quotes ?? [])
    .filter(
      (q): q is typeof q & {
        date: Date;
        open: number;
        high: number;
        low: number;
        close: number;
      } =>
        q.date instanceof Date &&
        typeof q.open === "number" &&
        typeof q.high === "number" &&
        typeof q.low === "number" &&
        typeof q.close === "number" &&
        q.open > 0 &&
        q.high > 0 &&
        q.low > 0 &&
        q.close > 0
    )
    .map((q) => ({
      time: formatDateYMD(q.date),
      open: Number((q.open * priceFactor).toFixed(decimals)),
      high: Number((q.high * priceFactor).toFixed(decimals)),
      low: Number((q.low * priceFactor).toFixed(decimals)),
      close: Number((q.close * priceFactor).toFixed(decimals)),
      volume: q.volume ?? undefined,
    }))
    .sort((a, b) => a.time.localeCompare(b.time));

  // Remove apenas duplicatas de mesma data (o Yahoo pode repetir o último dia).
  const deduped: CandlePoint[] = [];
  for (const candle of rawCandles) {
    const prev = deduped[deduped.length - 1];
    if (prev && prev.time === candle.time) {
      deduped[deduped.length - 1] = candle;
    } else {
      deduped.push(candle);
    }
  }

  if (deduped.length === 0) {
    throw new Error(`Yahoo Finance retornou histórico vazio para ${cleanSymbol}`);
  }

  const flagged = flagAnomalies(deduped);
  const anomalyCount = flagged.filter((c) => c.anomaly).length;

  const result: HistoryResponse = {
    symbol: cleanSymbol,
    range,
    interval: effectiveInterval,
    candles: flagged,
    anomalyCount,
    updatedAt: new Date().toISOString(),
    source: "yahoo",
    status: "success",
    freshness: "closing",
    fromCache: false,
    requested: 1,
    received: 1,
    missing: 0,
  };

  setCached(cacheKey, result, HISTORY_TTL_MS);
  return result;
}

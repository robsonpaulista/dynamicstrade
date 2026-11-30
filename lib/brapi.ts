import { getCached, getStaleCached, setCached } from "./cache";
import {
  deriveFreshness,
  getStockStatus,
  resolveQueryStatus,
} from "./status";
import type {
  CandlePoint,
  HistoryResponse,
  IndexQuote,
  QuotesResponse,
  StockQuote,
} from "./types";
import {
  fetchCepeaFeijaoHistoryAsChart,
  fetchCepeaMilhoHistoryAsChart,
  isCepeaFeijaoChartSymbol,
} from "./cepea-history";
import { fetchBcbMacroHistory } from "./macro";
import { fetchYahooHistory, fetchYahooQuotes, flagAnomalies } from "./yahoo";

const BRAPI_BASE_URL = "https://brapi.dev/api/quote";
const QUOTES_TTL_MS = 12_000;
const HISTORY_TTL_MS = 5 * 60 * 1000;

interface BrapiHistoricalPoint {
  date: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

interface BrapiQuoteItem {
  symbol: string;
  shortName?: string;
  longName?: string;
  regularMarketPrice?: number;
  regularMarketChangePercent?: number;
  regularMarketVolume?: number;
  regularMarketDayHigh?: number;
  regularMarketDayLow?: number;
  regularMarketPreviousClose?: number;
  marketCap?: number;
  regularMarketTime?: string;
  historicalDataPrice?: BrapiHistoricalPoint[];
}

interface BrapiResponse {
  results?: BrapiQuoteItem[];
}

function getBrapiToken(): string | null {
  const token = process.env.BRAPI_TOKEN?.trim();
  return token && token.length > 0 ? token : null;
}

function formatUnixDate(unixSeconds: number): string {
  const date = new Date(unixSeconds * 1000);
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(date.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Cotações de ações e índices. Ordem: brapi.dev (se houver token) -> Yahoo Finance -> cache -> indisponível.
 * Nunca retorna dados simulados.
 */
export async function fetchQuotes(symbols: string[]): Promise<QuotesResponse> {
  const normalized = Array.from(
    new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean))
  );
  const requested = normalized.length;
  const cacheKey = `quotes:${normalized.join(",")}`;

  const cached = getCached<QuotesResponse>(cacheKey);
  if (cached) {
    return { ...cached, fromCache: true };
  }

  const token = getBrapiToken();

  if (token) {
    try {
      const allSymbols = [...normalized, "^BVSP"];
      const url = `${BRAPI_BASE_URL}/${encodeURIComponent(allSymbols.join(","))}?token=${encodeURIComponent(token)}`;

      const response = await fetch(url, {
        cache: "no-store",
        signal: AbortSignal.timeout(8_000),
      });

      if (!response.ok) {
        throw new Error(`brapi.dev retornou HTTP ${response.status}`);
      }

      const payload = (await response.json()) as BrapiResponse;
      const items = payload.results ?? [];
      if (items.length === 0) {
        throw new Error("brapi.dev não retornou cotações");
      }

      const now = new Date().toISOString();
      const itemStatus = getStockStatus();
      const quotes: StockQuote[] = [];
      const indices: IndexQuote[] = [];

      for (const item of items) {
        const symbol = item.symbol.toUpperCase();
        const price = item.regularMarketPrice ?? 0;
        if (price <= 0) continue;

        if (symbol === "^BVSP") {
          indices.push({
            symbol: "^BVSP",
            label: "IBOV",
            price,
            changePercent: item.regularMarketChangePercent ?? 0,
            updatedAt: item.regularMarketTime ?? now,
            status: itemStatus,
          });
          continue;
        }

        quotes.push({
          symbol,
          shortName: item.shortName ?? item.longName ?? symbol,
          price,
          changeDay: item.regularMarketChangePercent ?? 0,
          changeWeek: null,
          changeMonth: null,
          changeYear: null,
          volume: item.regularMarketVolume ?? 0,
          high: item.regularMarketDayHigh ?? price,
          low: item.regularMarketDayLow ?? price,
          previousClose: item.regularMarketPreviousClose ?? 0,
          marketCap: item.marketCap,
          updatedAt: item.regularMarketTime ?? now,
          status: itemStatus,
        });
      }

      const received = quotes.length;
      const missing = Math.max(0, requested - received);
      const queryStatus = resolveQueryStatus(requested, received);
      const freshness = deriveFreshness([
        ...quotes.map((q) => q.status),
        ...indices.map((i) => i.status),
      ]);

      const result: QuotesResponse = {
        quotes,
        indices,
        updatedAt: now,
        source: "brapi",
        status: queryStatus,
        freshness,
        fromCache: false,
        requested,
        received,
        missing,
        warning:
          requested > 0 && received === 0
            ? `Nenhuma das ${requested} ações solicitadas retornou cotação válida.`
            : missing > 0
              ? `Cotações parciais: ${received} de ${requested} ações recebidas (${missing} ausentes).`
              : undefined,
      };

      setCached(cacheKey, result, QUOTES_TTL_MS);
      return result;
    } catch {
      // Segue para o Yahoo Finance abaixo
    }
  }

  try {
    const yahooResult = await fetchYahooQuotes(normalized);
    if (yahooResult.quotes.length > 0) {
      setCached(cacheKey, yahooResult, QUOTES_TTL_MS);
    }
    return yahooResult;
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Erro ao consultar cotações";
    const stale = getStaleCached<QuotesResponse>(cacheKey);

    if (stale && stale.quotes.length > 0) {
      const received = stale.quotes.length;
      const missing = Math.max(0, requested - received);
      return {
        ...stale,
        quotes: stale.quotes.map((q) => ({ ...q, status: "cache" as const })),
        indices: stale.indices.map((i) => ({ ...i, status: "cache" as const })),
        status: resolveQueryStatus(requested, received),
        freshness: "stale",
        fromCache: true,
        requested,
        received,
        missing,
        warning: `Cotações em cache desde ${stale.updatedAt} (${message})`,
      };
    }

    return {
      quotes: [],
      indices: [],
      updatedAt: new Date().toISOString(),
      source: "unavailable",
      status: "error",
      freshness: "unknown",
      fromCache: false,
      requested,
      received: 0,
      missing: requested,
      warning: `Cotações indisponíveis (${message})`,
    };
  }
}

export async function fetchHistory(
  symbol: string,
  range = "3mo",
  interval = "1d"
): Promise<HistoryResponse> {
  const cleanSymbol = symbol.trim().toUpperCase();
  if (cleanSymbol === "BCB:SELIC" || cleanSymbol === "BCB:IPCA12M") {
    return fetchBcbMacroHistory(cleanSymbol, range);
  }
  if (cleanSymbol === "CEPEA:77") {
    return fetchCepeaMilhoHistoryAsChart(range, interval);
  }
  if (isCepeaFeijaoChartSymbol(cleanSymbol)) {
    return fetchCepeaFeijaoHistoryAsChart(cleanSymbol, range, interval);
  }
  const cacheKey = `history:${cleanSymbol}:${range}:${interval}`;

  const cached = getCached<HistoryResponse>(cacheKey);
  if (cached) {
    return { ...cached, fromCache: true };
  }

  const token = getBrapiToken();

  if (token) {
    try {
      const url = `${BRAPI_BASE_URL}/${encodeURIComponent(cleanSymbol)}?range=${encodeURIComponent(range)}&interval=${encodeURIComponent(interval)}&token=${encodeURIComponent(token)}`;
      const response = await fetch(url, {
        cache: "no-store",
        signal: AbortSignal.timeout(8_000),
      });

      if (!response.ok) {
        throw new Error(`brapi.dev histórico retornou HTTP ${response.status}`);
      }

      const payload = (await response.json()) as BrapiResponse;
      const rawHistory = payload.results?.[0]?.historicalDataPrice ?? [];

      const candles: CandlePoint[] = rawHistory
        .filter(
          (pt) =>
            pt.open > 0 &&
            pt.high > 0 &&
            pt.low > 0 &&
            pt.close > 0 &&
            pt.date > 0
        )
        .map((pt) => ({
          time: formatUnixDate(pt.date),
          open: pt.open,
          high: pt.high,
          low: pt.low,
          close: pt.close,
          volume: pt.volume,
        }))
        .sort((a, b) => a.time.localeCompare(b.time));

      if (candles.length === 0) {
        throw new Error("Histórico vazio retornado pela brapi.dev");
      }

      const flagged = flagAnomalies(candles);
      const anomalyCount = flagged.filter((c) => c.anomaly).length;

      const result: HistoryResponse = {
        symbol: cleanSymbol,
        range,
        interval,
        candles: flagged,
        anomalyCount,
        updatedAt: new Date().toISOString(),
        source: "brapi",
        status: "success",
        freshness: "closing",
        fromCache: false,
        requested: 1,
        received: 1,
        missing: 0,
      };

      setCached(cacheKey, result, HISTORY_TTL_MS);
      return result;
    } catch {
      // Segue para o Yahoo Finance abaixo
    }
  }

  try {
    const safeInterval: "1d" | "1wk" | "1mo" =
      interval === "1wk" || interval === "1mo" ? interval : "1d";
    const yahooHistory = await fetchYahooHistory(
      cleanSymbol,
      range,
      safeInterval
    );
    setCached(cacheKey, yahooHistory, HISTORY_TTL_MS);
    return yahooHistory;
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Erro ao consultar histórico";
    const stale = getStaleCached<HistoryResponse>(cacheKey);

    if (stale && stale.candles.length > 0) {
      return {
        ...stale,
        status: "success",
        freshness: "stale",
        fromCache: true,
        requested: 1,
        received: 1,
        missing: 0,
        warning: `Histórico em cache desde ${stale.updatedAt} (${message})`,
      };
    }

    return {
      symbol: cleanSymbol,
      range,
      interval,
      candles: [],
      anomalyCount: 0,
      updatedAt: new Date().toISOString(),
      source: "unavailable",
      status: "unavailable",
      freshness: "unknown",
      fromCache: false,
      requested: 1,
      received: 0,
      missing: 1,
      warning: `Histórico indisponível (${message})`,
    };
  }
}

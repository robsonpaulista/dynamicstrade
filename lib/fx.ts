import { getCached, getStaleCached, setCached } from "./cache";
import { deriveFreshness, getFxStatus, resolveQueryStatus } from "./status";
import type { FxRate, FxResponse } from "./types";

const FX_PAIRS = [
  "USD-BRL",
  "EUR-BRL",
  "GBP-BRL",
  "CNY-BRL",
  "JPY-BRL",
  "ARS-BRL",
] as const;
const AWESOME_API_URL = `https://economia.awesomeapi.com.br/json/last/${FX_PAIRS.join(",")}`;
const FX_CACHE_KEY = "fx:all";
const FX_TTL_MS = 10_000;

interface AwesomeApiQuote {
  code: string;
  codein: string;
  name: string;
  high: string;
  low: string;
  varBid: string;
  pctChange: string;
  bid: string;
  ask: string;
  timestamp: string;
}

type AwesomeApiPayload = Record<string, AwesomeApiQuote>;

const FX_KEYS = [
  "USDBRL",
  "EURBRL",
  "GBPBRL",
  "CNYBRL",
  "JPYBRL",
  "ARSBRL",
] as const;

/**
 * Câmbio via AwesomeAPI. Não há dados simulados: se a fonte falhar e não houver
 * cache, a lista retorna vazia e a interface mostra "indisponível".
 */
export async function fetchFxRates(): Promise<FxResponse> {
  const cached = getCached<FxResponse>(FX_CACHE_KEY);
  if (cached) {
    return { ...cached, fromCache: true };
  }

  const requested = FX_PAIRS.length;

  try {
    const response = await fetch(AWESOME_API_URL, {
      cache: "no-store",
      signal: AbortSignal.timeout(6_000),
    });

    if (!response.ok) {
      throw new Error(`AwesomeAPI retornou HTTP ${response.status}`);
    }

    const data = (await response.json()) as AwesomeApiPayload;
    const now = new Date();
    const rates: FxRate[] = FX_KEYS.map((key) => data[key])
      .filter((item): item is AwesomeApiQuote => Boolean(item))
      .map((item) => {
        const timestamp = new Date(Number(item.timestamp) * 1000).toISOString();
        return {
          code: `${item.code}-${item.codein}`,
          name: item.name.split("/")[0]?.trim() ?? item.code,
          bid: Number(item.bid),
          ask: Number(item.ask),
          change: Number(item.varBid),
          changePercent: Number(item.pctChange),
          high: Number(item.high),
          low: Number(item.low),
          timestamp,
          status: getFxStatus(timestamp, now),
        };
      })
      .filter((r) => Number.isFinite(r.bid) && r.bid > 0);

    if (rates.length === 0) {
      throw new Error("Resposta vazia da AwesomeAPI");
    }

    const received = rates.length;
    const missing = Math.max(0, requested - received);
    const status = resolveQueryStatus(requested, received);
    const freshness = deriveFreshness(rates.map((r) => r.status));

    const result: FxResponse = {
      rates,
      updatedAt: now.toISOString(),
      source: "awesomeapi",
      status,
      freshness,
      fromCache: false,
      requested,
      received,
      missing,
      warning:
        missing > 0
          ? `Câmbio parcial: ${received} de ${requested} pares recebidos.`
          : undefined,
    };

    setCached(FX_CACHE_KEY, result, FX_TTL_MS);
    return result;
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Erro ao consultar câmbio";
    const stale = getStaleCached<FxResponse>(FX_CACHE_KEY);

    if (stale && stale.rates.length > 0) {
      const received = stale.rates.length;
      const missing = Math.max(0, requested - received);
      return {
        ...stale,
        rates: stale.rates.map((r) => ({ ...r, status: "cache" as const })),
        status: resolveQueryStatus(requested, received),
        freshness: "stale",
        fromCache: true,
        requested,
        received,
        missing,
        warning: `Câmbio em cache desde ${stale.updatedAt} (${message})`,
      };
    }

    return {
      rates: [],
      updatedAt: new Date().toISOString(),
      source: "unavailable",
      status: "error",
      freshness: "unknown",
      fromCache: false,
      requested,
      received: 0,
      missing: requested,
      warning: `Câmbio indisponível (${message})`,
    };
  }
}

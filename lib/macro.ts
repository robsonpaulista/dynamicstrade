import { getCached, getStaleCached, setCached } from "./cache";
import { resolveQueryStatus } from "./status";
import type {
  CandlePoint,
  HistoryResponse,
  MacroIndicator,
  MacroResponse,
} from "./types";

const MACRO_CACHE_KEY = "macro:bcb";
const MACRO_TTL_MS = 60 * 60 * 1000; // 60 minutos

const BCB_SELIC_URL =
  "https://api.bcb.gov.br/dados/serie/bcdata.sgs.432/dados/ultimos/1?formato=json";
const BCB_IPCA12M_URL =
  "https://api.bcb.gov.br/dados/serie/bcdata.sgs.13522/dados/ultimos/1?formato=json";

interface BcbSgsEntry {
  data: string;
  valor: string;
}

interface BcbFocusEntry {
  Indicador: string;
  Data: string;
  DataReferencia: string;
  Mediana: number;
}

interface BcbFocusPayload {
  value?: BcbFocusEntry[];
}

function parseBrDateToIso(brDate: string): string {
  const parts = brDate.trim().split("/");
  if (parts.length !== 3) return new Date().toISOString();
  const [dd, mm, yyyy] = parts;
  const parsed = new Date(`${yyyy}-${mm}-${dd}T12:00:00.000Z`);
  return Number.isNaN(parsed.getTime())
    ? new Date().toISOString()
    : parsed.toISOString();
}

async function fetchBcbSgs(url: string): Promise<BcbSgsEntry | null> {
  const res = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(7_000),
  });
  if (!res.ok) {
    throw new Error(`BCB SGS retornou HTTP ${res.status}`);
  }
  const data = (await res.json()) as BcbSgsEntry[];
  return data[0] ?? null;
}

async function fetchBcbFocus(
  indicador: "Câmbio" | "Selic",
  targetYear: string
): Promise<BcbFocusEntry | null> {
  const filter = encodeURIComponent(
    `Indicador eq '${indicador}' and DataReferencia eq '${targetYear}'`
  );
  const url = `https://olinda.bcb.gov.br/olinda/servico/Expectativas/versao/v1/odata/ExpectativasMercadoAnuais?$filter=${filter}&$top=1&$orderby=Data%20desc&$format=json`;
  const res = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(7_000),
  });
  if (!res.ok) {
    throw new Error(`BCB Focus retornou HTTP ${res.status}`);
  }
  const payload = (await res.json()) as BcbFocusPayload;
  return payload.value?.[0] ?? null;
}

/**
 * Indicadores macroeconômicos oficiais do Banco Central do Brasil:
 * Selic Meta (SGS 432), IPCA 12m (SGS 13522), Focus Dólar e Focus Selic (Olinda).
 */
export async function fetchMacroIndicators(
  now: Date = new Date()
): Promise<MacroResponse> {
  const cached = getCached<MacroResponse>(MACRO_CACHE_KEY);
  if (cached) {
    return { ...cached, fromCache: true };
  }

  const requested = 4;
  const targetYear = String(now.getUTCFullYear());

  const [selicRes, ipcaRes, focusUsdRes, focusSelicRes] =
    await Promise.allSettled([
      fetchBcbSgs(BCB_SELIC_URL),
      fetchBcbSgs(BCB_IPCA12M_URL),
      fetchBcbFocus("Câmbio", targetYear),
      fetchBcbFocus("Selic", targetYear),
    ]);

  const indicators: MacroIndicator[] = [];

  if (selicRes.status === "fulfilled" && selicRes.value) {
    const val = Number(selicRes.value.valor);
    if (Number.isFinite(val)) {
      indicators.push({
        id: "selic",
        label: "Selic Meta",
        value: val,
        unit: "%",
        reference: selicRes.value.data,
        source: "BCB SGS",
        updatedAt: parseBrDateToIso(selicRes.value.data),
        status: "close",
      });
    }
  }

  if (ipcaRes.status === "fulfilled" && ipcaRes.value) {
    const val = Number(ipcaRes.value.valor);
    if (Number.isFinite(val)) {
      indicators.push({
        id: "ipca12m",
        label: "IPCA 12m",
        value: val,
        unit: "%",
        reference: ipcaRes.value.data,
        source: "BCB/IBGE",
        updatedAt: parseBrDateToIso(ipcaRes.value.data),
        status: "close",
      });
    }
  }

  if (focusUsdRes.status === "fulfilled" && focusUsdRes.value) {
    const val = Number(focusUsdRes.value.Mediana);
    if (Number.isFinite(val)) {
      indicators.push({
        id: "focus-usd",
        label: `Focus USD ${targetYear}`,
        value: val,
        unit: "BRL",
        reference: focusUsdRes.value.Data,
        source: "Expectativa de mercado (mediana Focus/BCB — não é projeção oficial do BC)",
        updatedAt: new Date(`${focusUsdRes.value.Data}T12:00:00.000Z`).toISOString(),
        status: "close",
      });
    }
  }

  if (focusSelicRes.status === "fulfilled" && focusSelicRes.value) {
    const val = Number(focusSelicRes.value.Mediana);
    if (Number.isFinite(val)) {
      indicators.push({
        id: "focus-selic",
        label: `Focus Selic ${targetYear}`,
        value: val,
        unit: "%",
        reference: focusSelicRes.value.Data,
        source: "Expectativa de mercado (mediana Focus/BCB — não é projeção oficial do BC)",
        updatedAt: new Date(`${focusSelicRes.value.Data}T12:00:00.000Z`).toISOString(),
        status: "close",
      });
    }
  }

  if (indicators.length === 0) {
    const stale = getStaleCached<MacroResponse>(MACRO_CACHE_KEY);
    if (stale && stale.indicators.length > 0) {
      return {
        ...stale,
        indicators: stale.indicators.map((i) => ({ ...i, status: "cache" })),
        freshness: "stale",
        fromCache: true,
        warning: `Indicadores macro em cache desde ${stale.updatedAt}`,
      };
    }

    return {
      indicators: [],
      updatedAt: now.toISOString(),
      source: "unavailable",
      status: "error",
      freshness: "unknown",
      fromCache: false,
      requested,
      received: 0,
      missing: requested,
      warning: "Indicadores macro do BCB indisponíveis no momento.",
    };
  }

  const received = indicators.length;
  const missing = Math.max(0, requested - received);
  const result: MacroResponse = {
    indicators,
    updatedAt: now.toISOString(),
    source: "bcb",
    status: resolveQueryStatus(requested, received),
    freshness: "closing",
    fromCache: false,
    requested,
    received,
    missing,
    warning:
      missing > 0
        ? `Indicadores macro parciais: ${received} de ${requested} recebidos.`
        : undefined,
  };

  setCached(MACRO_CACHE_KEY, result, MACRO_TTL_MS);
  return result;
}

const BCB_HISTORY_TTL_MS = 60 * 60 * 1000;

function formatBrDate(date: Date): string {
  const dd = String(date.getUTCDate()).padStart(2, "0");
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const yyyy = date.getUTCFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function getBcbStartDate(symbol: string, range: string, now: Date): Date {
  const start = new Date(now);
  const isMonthly = symbol === "BCB:IPCA12M";
  switch (range) {
    case "5d":
      start.setMonth(start.getMonth() - (isMonthly ? 12 : 1));
      break;
    case "1mo":
      start.setMonth(start.getMonth() - (isMonthly ? 12 : 2));
      break;
    case "3mo":
      start.setMonth(start.getMonth() - (isMonthly ? 12 : 3));
      break;
    case "6mo":
      start.setMonth(start.getMonth() - (isMonthly ? 18 : 6));
      break;
    case "1y":
      start.setFullYear(start.getFullYear() - (isMonthly ? 2 : 1));
      break;
    case "2y":
      start.setFullYear(start.getFullYear() - (isMonthly ? 3 : 2));
      break;
    case "6y":
      return new Date(Date.UTC(now.getUTCFullYear() - 5, 0, 1));
    case "5y":
    default:
      start.setFullYear(start.getFullYear() - 5);
      break;
  }
  return start;
}

/**
 * Histórico oficial da Selic Meta (SGS 432) ou IPCA 12m (SGS 13522) no BCB.
 */
export async function fetchBcbMacroHistory(
  symbol: "BCB:SELIC" | "BCB:IPCA12M",
  range = "1y"
): Promise<HistoryResponse> {
  const cacheKey = `macro:history:${symbol}:${range}`;
  const cached = getCached<HistoryResponse>(cacheKey);
  if (cached) {
    return { ...cached, fromCache: true };
  }

  const now = new Date();
  const seriesId = symbol === "BCB:SELIC" ? "432" : "13522";
  const startDate = formatBrDate(getBcbStartDate(symbol, range, now));
  const endDate = formatBrDate(now);
  const url = `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${seriesId}/dados?formato=json&dataInicial=${startDate}&dataFinal=${endDate}`;

  try {
    const res = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) {
      throw new Error(`BCB SGS ${seriesId} retornou HTTP ${res.status}`);
    }
    const rows = (await res.json()) as BcbSgsEntry[];
    const deduped = new Map<string, CandlePoint>();

    for (const row of rows) {
      const parts = row.data.trim().split("/");
      const val = Number(row.valor);
      if (parts.length !== 3 || !Number.isFinite(val)) continue;
      const [dd, mm, yyyy] = parts;
      const ymd = `${yyyy}-${mm}-${dd}`;
      deduped.set(ymd, {
        time: ymd,
        open: val,
        high: val,
        low: val,
        close: val,
      });
    }

    const candles = Array.from(deduped.values()).sort((a, b) =>
      a.time.localeCompare(b.time)
    );
    if (candles.length === 0) {
      throw new Error(`Série BCB ${seriesId} retornou vazia`);
    }

    const result: HistoryResponse = {
      symbol,
      range,
      interval: symbol === "BCB:IPCA12M" ? "1mo" : "1d",
      candles,
      anomalyCount: 0,
      updatedAt: new Date().toISOString(),
      source: "bcb",
      status: "success",
      freshness: "closing",
      fromCache: false,
      requested: 1,
      received: 1,
      missing: 0,
    };

    setCached(cacheKey, result, BCB_HISTORY_TTL_MS);
    return result;
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Erro ao consultar BCB SGS";
    const stale = getStaleCached<HistoryResponse>(cacheKey);
    if (stale && stale.candles.length > 0) {
      return {
        ...stale,
        freshness: "stale",
        fromCache: true,
        warning: `Histórico BCB em cache desde ${stale.updatedAt} (${message})`,
      };
    }

    return {
      symbol,
      range,
      interval: "1d",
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
      warning: `Histórico BCB indisponível (${message})`,
    };
  }
}

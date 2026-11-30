import { clearCache, getCached, setCached } from "./cache";
import { fetchCepeaIndicators } from "./cepea";
import { getDb } from "./db";
import type {
  CandlePoint,
  CepeaHistoryResponse,
  DataFreshness,
  HistoryResponse,
} from "./types";

/** Identificador do indicador no banco (schema dynamics_trade). */
export const CEPEA_MILHO_INDICATOR_ID = "milho";
export const CEPEA_MILHO_WIDGET_ID = 77;
export const CEPEA_MILHO_UNIT = "R$/saca 60 kg";
export const CEPEA_MILHO_SOURCE_LABEL = "CEPEA/ESALQ · histórico próprio";
export const CEPEA_MILHO_DAILY_SOURCE = "CEPEA/ESALQ (widget diário)";

const CEPEA_DB_CACHE_PREFIX = "cepea-db:";
const CEPEA_MILHO_CACHE_KEY = `${CEPEA_DB_CACHE_PREFIX}milho`;
/** Indicador CEPEA só muda 1x por dia útil: 6h de cache evita leituras repetidas no Supabase. */
const CEPEA_MILHO_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

export interface CepeaDailyRow {
  /** Data no formato YYYY-MM-DD. */
  time: string;
  priceBrl: number;
  priceUsd: number | null;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Converte linhas diárias do CEPEA em candles (OHLC iguais ao preço do dia,
 * pois o indicador é um único valor por dia). Ignora valores inválidos e
 * ordena por data. Função pura, coberta por testes.
 */
export function toCepeaCandles(rows: readonly CepeaDailyRow[]): CandlePoint[] {
  return rows
    .filter(
      (r) =>
        /^\d{4}-\d{2}-\d{2}$/.test(r.time) &&
        Number.isFinite(r.priceBrl) &&
        r.priceBrl > 0
    )
    .slice()
    .sort((a, b) => a.time.localeCompare(b.time))
    .map((r) => ({
      time: r.time,
      open: r.priceBrl,
      high: r.priceBrl,
      low: r.priceBrl,
      close: r.priceBrl,
    }));
}

/**
 * Atualidade do último ponto: o CEPEA publica diariamente em dias úteis.
 * Até 4 dias corridos de diferença é tratado como fechamento recente.
 */
export function deriveCepeaFreshness(
  lastDate: string | null,
  now: Date
): DataFreshness {
  if (!lastDate) return "unknown";
  const lastMs = new Date(`${lastDate}T12:00:00Z`).getTime();
  if (!Number.isFinite(lastMs)) return "unknown";
  const ageDays = (now.getTime() - lastMs) / MS_PER_DAY;
  return ageDays <= 4 ? "closing" : "stale";
}

/**
 * Recorta a série diária do CEPEA de acordo com o período selecionado no gráfico
 * (5d, 1mo, 3mo, 6mo, 1y, 2y, 5y, 6y), usando a data do último ponto disponível
 * como referência. Função pura, coberta por testes.
 */
export function filterCepeaCandlesByRange(
  candles: readonly CandlePoint[],
  range: string
): CandlePoint[] {
  if (candles.length === 0) return [];
  const last = candles[candles.length - 1]!;
  const lastDate = new Date(`${last.time}T12:00:00Z`);
  if (Number.isNaN(lastDate.getTime())) return [...candles];

  const start = new Date(lastDate.getTime());
  switch (range) {
    case "5d":
      start.setUTCDate(start.getUTCDate() - 7);
      break;
    case "1mo":
      start.setUTCMonth(start.getUTCMonth() - 1);
      break;
    case "3mo":
      start.setUTCMonth(start.getUTCMonth() - 3);
      break;
    case "6mo":
      start.setUTCMonth(start.getUTCMonth() - 6);
      break;
    case "1y":
      start.setUTCFullYear(start.getUTCFullYear() - 1);
      break;
    case "2y":
      start.setUTCFullYear(start.getUTCFullYear() - 2);
      break;
    case "5y":
      start.setUTCFullYear(start.getUTCFullYear() - 5);
      break;
    case "6y":
      start.setUTCFullYear(start.getUTCFullYear() - 5);
      start.setUTCMonth(0, 1);
      break;
    default:
      return [...candles];
  }

  const startIso = start.toISOString().slice(0, 10);
  return candles.filter((c) => c.time >= startIso);
}

export async function fetchCepeaMilhoHistoryAsChart(
  range = "3mo",
  interval = "1d",
  now: Date = new Date()
): Promise<HistoryResponse> {
  const full = await fetchCepeaMilhoHistory(now);
  const candles = filterCepeaCandlesByRange(full.candles, range);

  return {
    symbol: "CEPEA:77",
    range,
    interval,
    candles,
    anomalyCount: 0,
    updatedAt: full.updatedAt,
    source: full.source,
    status: full.status,
    freshness: full.freshness,
    fromCache: full.fromCache,
    requested: full.requested,
    received: candles.length > 0 ? 1 : 0,
    missing: candles.length > 0 ? 0 : 1,
    warning: full.warning,
  };
}

/**
 * Converte data no formato brasileiro dd/mm/aaaa para ISO YYYY-MM-DD.
 * Retorna null se o formato ou calendário for inválido. Função pura, coberta por testes.
 */
export function parseBrDateToIso(brDate: string): string | null {
  const match = brDate.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 2000) {
    return null;
  }
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return `${match[3]}-${match[2]}-${match[1]}`;
}

export interface CepeaDailyCaptureResult {
  ok: boolean;
  indicatorId: string;
  priceDate: string | null;
  priceBrl: number | null;
  source: string;
  capturedAt: string;
  message: string;
}

/**
 * Captura o indicador diário atual do Milho (CEPEA id=77) via widget público
 * e grava com upsert em dynamics_trade.cepea_indicator_daily.
 */
export async function captureDailyCepeaMilho(
  now: Date = new Date()
): Promise<CepeaDailyCaptureResult> {
  const capturedAt = now.toISOString();
  const indicators = await fetchCepeaIndicators();
  const milho = indicators.find((item) => item.id === CEPEA_MILHO_WIDGET_ID);

  if (!milho) {
    return {
      ok: false,
      indicatorId: CEPEA_MILHO_INDICATOR_ID,
      priceDate: null,
      priceBrl: null,
      source: CEPEA_MILHO_DAILY_SOURCE,
      capturedAt,
      message: "Indicador Milho (id=77) não retornado pelo widget do CEPEA.",
    };
  }

  const priceDate = parseBrDateToIso(milho.date);
  if (!priceDate || !Number.isFinite(milho.valueBrl) || milho.valueBrl <= 0) {
    return {
      ok: false,
      indicatorId: CEPEA_MILHO_INDICATOR_ID,
      priceDate,
      priceBrl: milho.valueBrl,
      source: CEPEA_MILHO_DAILY_SOURCE,
      capturedAt,
      message: `Dados inválidos recebidos do CEPEA (data="${milho.date}", valor=${milho.valueBrl}).`,
    };
  }

  await getDb().query(
    `insert into dynamics_trade.cepea_indicator_daily
       (indicator_id, price_date, price_brl, price_usd, source, source_file, imported_at)
     values ($1, $2, $3, null, $4, null, $5)
     on conflict (indicator_id, price_date) do update set
       price_brl   = excluded.price_brl,
       source      = excluded.source,
       imported_at = excluded.imported_at`,
    [
      CEPEA_MILHO_INDICATOR_ID,
      priceDate,
      milho.valueBrl,
      CEPEA_MILHO_DAILY_SOURCE,
      capturedAt,
    ]
  );

  // Invalida o cache em memória para que a próxima leitura já reflita o novo fechamento
  clearCache(CEPEA_DB_CACHE_PREFIX);

  return {
    ok: true,
    indicatorId: CEPEA_MILHO_INDICATOR_ID,
    priceDate,
    priceBrl: milho.valueBrl,
    source: CEPEA_MILHO_DAILY_SOURCE,
    capturedAt,
    message: `Milho CEPEA ${priceDate} gravado com sucesso (R$ ${milho.valueBrl.toFixed(2)}).`,
  };
}

export async function fetchCepeaMilhoHistory(
  now: Date = new Date()
): Promise<CepeaHistoryResponse> {
  const cached = getCached<CepeaHistoryResponse>(CEPEA_MILHO_CACHE_KEY);
  if (cached) {
    return { ...cached, fromCache: true };
  }

  const updatedAt = now.toISOString();

  try {
    const result = await getDb().query<{
      time: string;
      price_brl: string;
      price_usd: string | null;
    }>(
      `select to_char(price_date, 'YYYY-MM-DD') as time, price_brl, price_usd
         from dynamics_trade.cepea_indicator_daily
        where indicator_id = $1
        order by price_date asc`,
      [CEPEA_MILHO_INDICATOR_ID]
    );

    const rows: CepeaDailyRow[] = result.rows.map((r) => ({
      time: r.time,
      priceBrl: Number(r.price_brl),
      priceUsd: r.price_usd === null ? null : Number(r.price_usd),
    }));
    const candles = toCepeaCandles(rows);
    const lastDate = candles.length > 0 ? candles[candles.length - 1]!.time : null;
    const firstDate = candles.length > 0 ? candles[0]!.time : null;
    const hasData = candles.length > 0;

    const response: CepeaHistoryResponse = {
      status: hasData ? "success" : "unavailable",
      freshness: deriveCepeaFreshness(lastDate, now),
      fromCache: false,
      requested: 1,
      received: hasData ? 1 : 0,
      missing: hasData ? 0 : 1,
      indicatorId: CEPEA_MILHO_INDICATOR_ID,
      unit: CEPEA_MILHO_UNIT,
      candles,
      firstDate,
      lastDate,
      observations: candles.length,
      source: hasData ? "cepea-db" : "unavailable",
      updatedAt,
      warning: hasData
        ? undefined
        : "Nenhum registro do CEPEA Milho encontrado no banco.",
    };

    if (hasData) {
      setCached(CEPEA_MILHO_CACHE_KEY, response, CEPEA_MILHO_CACHE_TTL_MS);
    }

    return response;
  } catch (err: unknown) {
    const detail = err instanceof Error ? err.message : "erro desconhecido";
    console.error("[cepea] falha ao consultar histórico do Milho:", detail);
    return {
      status: "error",
      freshness: "unknown",
      fromCache: false,
      requested: 1,
      received: 0,
      missing: 1,
      indicatorId: CEPEA_MILHO_INDICATOR_ID,
      unit: CEPEA_MILHO_UNIT,
      candles: [],
      firstDate: null,
      lastDate: null,
      observations: 0,
      source: "unavailable",
      updatedAt,
      warning: "Histórico CEPEA Milho indisponível no momento (falha ao consultar o banco).",
    };
  }
}

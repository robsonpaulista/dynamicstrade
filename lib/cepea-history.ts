import { clearCache, getCached, setCached } from "./cache";
import { fetchCepeaIndicators } from "./cepea";
import { getDb } from "./db";
import type {
  CandlePoint,
  CepeaHistoryResponse,
  CepeaIndicator,
  CepeaRegionalQuote,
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

const CEPEA_FEIJAO_CACHE_KEY = `${CEPEA_DB_CACHE_PREFIX}feijao-latest`;

const FEIJAO_REGION_LABELS: Readonly<Record<string, string>> = {
  barreiras: "Barreiras (BA)",
  "belo-horizonte": "Belo Horizonte (MG)",
  campinas: "Campinas (SP)",
  "centro-noroeste-goiano": "Centro/Noroeste Goiano",
  curitiba: "Curitiba (PR)",
  "distrito-federal": "Distrito Federal",
  itapeva: "Itapeva (SP)",
  "jequitinhonha-vale": "Jequitinhonha/Vale (MG)",
  "leste-de-sc": "Leste de SC",
  "leste-goiano": "Leste Goiano",
  "metade-sul-do-parana": "Metade Sul do Paraná",
  navirai: "Naviraí (MS)",
  "nordeste-rio-grandense": "Nordeste Rio-grandense",
  "noroeste-de-minas": "Noroeste de Minas",
  "noroeste-do-parana": "Noroeste do Paraná",
  "norte-goiano": "Norte Goiano",
  "oeste-catarinense": "Oeste Catarinense",
  "presidente-prudente-aracatuba": "Pres. Prudente/Araçatuba",
  "primavera-do-leste": "Primavera do Leste (MT)",
  "s-jose-do-rio-preto-rib-preto": "S.J. Rio Preto/Rib. Preto",
  "sao-paulo": "São Paulo",
  sorriso: "Sorriso (MT)",
  "sul-goiano": "Sul Goiano",
  "sul-sudoeste-de-minas": "Sul/Sudoeste de Minas",
  "triang-mineiro-alto-paranaiba": "Triâng. Mineiro/Alto Paranaíba",
};

interface FeijaoGroupConfig {
  id: number;
  prefix: string;
  name: string;
  referenceRegionSlug: string;
}

const FEIJAO_GROUPS: readonly FeijaoGroupConfig[] = [
  {
    id: 901,
    prefix: "feijao-carioca-p12:",
    name: "Feijão-Carioca P12 / Nota 9+",
    referenceRegionSlug: "sao-paulo",
  },
  {
    id: 902,
    prefix: "feijao-carioca-n8:",
    name: "Feijão-Carioca Notas 8 e 8,5",
    referenceRegionSlug: "sao-paulo",
  },
  {
    id: 903,
    prefix: "feijao-preto-t1:",
    name: "Feijão-Preto Tipo 1",
    referenceRegionSlug: "curitiba",
  },
] as const;

const FEIJAO_CHART_INDICATOR_MAP: Readonly<Record<string, string>> = {
  "CEPEA:901": "feijao-carioca-p12:sao-paulo",
  "CEPEA:902": "feijao-carioca-n8:sao-paulo",
  "CEPEA:903": "feijao-preto-t1:curitiba",
};

const FEIJAO_DB_PREFIX = "CEPEA:DB:";

export function isCepeaFeijaoChartSymbol(symbol: string): boolean {
  const upper = symbol.trim().toUpperCase();
  if (Object.prototype.hasOwnProperty.call(FEIJAO_CHART_INDICATOR_MAP, upper)) {
    return true;
  }
  if (upper.startsWith(FEIJAO_DB_PREFIX)) {
    const indicatorId = upper.slice(FEIJAO_DB_PREFIX.length).toLowerCase();
    return /^feijao-[a-z0-9-]+:[a-z0-9-]+$/.test(indicatorId);
  }
  return false;
}

export async function fetchCepeaFeijaoHistoryAsChart(
  symbol: string,
  range = "3mo",
  interval = "1d",
  now: Date = new Date()
): Promise<HistoryResponse> {
  const upper = symbol.trim().toUpperCase();
  const indicatorId = upper.startsWith(FEIJAO_DB_PREFIX)
    ? upper.slice(FEIJAO_DB_PREFIX.length).toLowerCase()
    : FEIJAO_CHART_INDICATOR_MAP[upper];
  const updatedAt = now.toISOString();

  if (!indicatorId) {
    return {
      symbol,
      range,
      interval,
      candles: [],
      anomalyCount: 0,
      updatedAt,
      source: "unavailable",
      status: "unavailable",
      freshness: "unknown",
      fromCache: false,
      requested: 1,
      received: 0,
      missing: 1,
      warning: "Série de Feijão não mapeada.",
    };
  }

  const cacheKey = `${CEPEA_DB_CACHE_PREFIX}series:${indicatorId}`;
  let allCandles = getCached<CandlePoint[]>(cacheKey);
  let fromCache = Boolean(allCandles);

  if (!allCandles) {
    try {
      const result = await getDb().query<{
        time: string;
        price_brl: string;
      }>(
        `select to_char(price_date, 'YYYY-MM-DD') as time, price_brl
           from dynamics_trade.cepea_indicator_daily
          where indicator_id = $1
          order by price_date asc`,
        [indicatorId]
      );
      allCandles = toCepeaCandles(
        result.rows.map((r) => ({
          time: r.time,
          priceBrl: Number(r.price_brl),
          priceUsd: null,
        }))
      );
      if (allCandles.length > 0) {
        setCached(cacheKey, allCandles, CEPEA_MILHO_CACHE_TTL_MS);
      }
      fromCache = false;
    } catch (err: unknown) {
      const detail = err instanceof Error ? err.message : "erro desconhecido";
      console.error(`[cepea] falha ao consultar série ${indicatorId}:`, detail);
      return {
        symbol,
        range,
        interval,
        candles: [],
        anomalyCount: 0,
        updatedAt,
        source: "unavailable",
        status: "error",
        freshness: "unknown",
        fromCache: false,
        requested: 1,
        received: 0,
        missing: 1,
        warning: "Histórico CEPEA Feijão indisponível no momento.",
      };
    }
  }

  const candles = filterCepeaCandlesByRange(allCandles, range);
  const lastDate =
    allCandles.length > 0 ? allCandles[allCandles.length - 1]!.time : null;
  const hasData = candles.length > 0;

  return {
    symbol,
    range,
    interval,
    candles,
    anomalyCount: 0,
    updatedAt,
    source: hasData ? "cepea-db" : "unavailable",
    status: hasData ? "success" : "unavailable",
    freshness: deriveCepeaFreshness(lastDate, now),
    fromCache,
    requested: 1,
    received: hasData ? 1 : 0,
    missing: hasData ? 0 : 1,
    warning: hasData
      ? undefined
      : "Nenhum histórico encontrado para este tipo de Feijão.",
  };
}

function formatIsoDateToBr(isoDate: string): string {
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

/**
 * Busca a última cotação gravada no banco (dynamics_trade.cepea_indicator_daily)
 * para as séries de Feijão (CEPEA/CNA) e agrupa nos 3 indicadores principais
 * exibidos em Commodities -> Mercado Brasileiro.
 */
export async function fetchCepeaFeijaoIndicators(): Promise<CepeaIndicator[]> {
  const cached = getCached<CepeaIndicator[]>(CEPEA_FEIJAO_CACHE_KEY);
  if (cached) return cached;

  try {
    const result = await getDb().query<{
      indicator_id: string;
      price_date: string;
      price_brl: string;
    }>(
      `select distinct on (indicator_id)
              indicator_id,
              to_char(price_date, 'YYYY-MM-DD') as price_date,
              price_brl
         from dynamics_trade.cepea_indicator_daily
        where indicator_id like 'feijao-%'
        order by indicator_id, price_date desc`
    );

    if (result.rows.length === 0) return [];

    const indicators: CepeaIndicator[] = [];

    for (const group of FEIJAO_GROUPS) {
      const groupRows = result.rows.filter((r) =>
        r.indicator_id.startsWith(group.prefix)
      );
      if (groupRows.length === 0) continue;

      const regions: CepeaRegionalQuote[] = groupRows
        .map((r) => {
          const slug = r.indicator_id.slice(group.prefix.length);
          return {
            indicatorId: r.indicator_id,
            region: FEIJAO_REGION_LABELS[slug] ?? slug,
            valueBrl: Number(r.price_brl),
            date: formatIsoDateToBr(r.price_date),
          };
        })
        .filter((r) => Number.isFinite(r.valueBrl) && r.valueBrl > 0)
        .sort((a, b) => a.region.localeCompare(b.region, "pt-BR"));

      if (regions.length === 0) continue;

      const refIndicatorId = `${group.prefix}${group.referenceRegionSlug}`;
      const reference =
        regions.find((r) => r.indicatorId === refIndicatorId) ?? regions[0]!;

      indicators.push({
        id: group.id,
        name: group.name,
        unit: "sc 60kg",
        currencySymbol: "R$",
        value: reference.valueBrl,
        valueBrl: reference.valueBrl,
        date: reference.date,
        sourceNote: `CEPEA/CNA · ref. ${reference.region} (${regions.length} praças)`,
        regions,
      });
    }

    if (indicators.length > 0) {
      setCached(CEPEA_FEIJAO_CACHE_KEY, indicators, CEPEA_MILHO_CACHE_TTL_MS);
    }

    return indicators;
  } catch (err: unknown) {
    const detail = err instanceof Error ? err.message : "erro desconhecido";
    console.error("[cepea] falha ao consultar indicadores de Feijão:", detail);
    return [];
  }
}

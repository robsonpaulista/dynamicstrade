export type AssetCategory = "acoes" | "commodities" | "moedas" | "indices";

/**
 * Situação de cada cotação exibida:
 * - live: cotação recente da fonte (ex.: câmbio atualizado há <= 15 min)
 * - delayed: fonte com atraso conhecido (~15 min durante o pregão)
 * - close: último fechamento (mercado fechado)
 * - cache: última cotação válida guardada em memória (fonte indisponível agora)
 * - unavailable: nenhuma cotação válida disponível
 */
export type DataStatus = "live" | "delayed" | "close" | "cache" | "unavailable";

/** Resultado operacional da consulta à API (separado de origem e atualidade). */
export type QueryStatus = "success" | "partial" | "unavailable" | "error";

/**
 * Atualidade dos dados retornados.
 * Nota: nenhuma fonte gratuita atual é classificada como "realtime" sem garantia contratual.
 */
export type DataFreshness =
  | "realtime"
  | "delayed"
  | "closing"
  | "stale"
  | "unknown";

/** Metadados estruturados de confiabilidade presentes em todas as rotas de mercado. */
export interface ApiResponseMeta {
  status: QueryStatus;
  freshness: DataFreshness;
  fromCache: boolean;
  requested: number;
  received: number;
  missing: number;
}

export interface FxRate {
  code: string;
  name: string;
  bid: number;
  ask: number;
  change: number;
  changePercent: number;
  high: number;
  low: number;
  timestamp: string;
  status: DataStatus;
}

export interface FxResponse extends ApiResponseMeta {
  rates: FxRate[];
  updatedAt: string;
  source: "awesomeapi" | "unavailable";
  warning?: string;
}

export interface StockQuote {
  symbol: string;
  shortName: string;
  price: number;
  changeDay: number;
  changeWeek: number | null;
  changeMonth: number | null;
  changeYear: number | null;
  volume: number;
  volumeIsAverage?: boolean;
  high: number;
  low: number;
  previousClose: number;
  marketCap?: number;
  updatedAt: string;
  status: DataStatus;
}

export interface CommodityQuote {
  symbol: string;
  displayCode: string;
  name: string;
  unit: string;
  exchange: string;
  currency: "USD" | "USc";
  price: number;
  priceUsd: number;
  changeDay: number;
  changeWeek: number | null;
  changeMonth: number | null;
  changeYear: number | null;
  updatedAt: string;
  status: DataStatus;
}

export interface CepeaRegionalQuote {
  indicatorId: string;
  region: string;
  valueBrl: number;
  date: string;
}

export interface CepeaIndicator {
  id: number;
  name: string;
  unit: string;
  currencySymbol: string;
  value: number;
  /** Valor normalizado em R$ (para itens em centavos ¢R$, divide por 100). */
  valueBrl: number;
  date: string;
  relatedSymbol?: string;
  /** Nota de origem opcional (ex.: CEPEA/CNA · banco próprio). */
  sourceNote?: string;
  /** Cotações regionais (ex.: praças de Feijão CEPEA/CNA). */
  regions?: CepeaRegionalQuote[];
}

export interface IndexQuote {
  symbol: string;
  label: string;
  name?: string;
  region?: string;
  price: number;
  changePercent: number;
  changeWeek?: number | null;
  changeMonth?: number | null;
  changeYear?: number | null;
  updatedAt: string;
  status: DataStatus;
}

export interface QuotesResponse extends ApiResponseMeta {
  quotes: StockQuote[];
  indices: IndexQuote[];
  updatedAt: string;
  source: "brapi" | "yahoo" | "unavailable";
  warning?: string;
}

export interface CommoditiesResponse extends ApiResponseMeta {
  commodities: CommodityQuote[];
  cepea: CepeaIndicator[];
  updatedAt: string;
  source: "yahoo" | "unavailable";
  warning?: string;
}

export interface CandlePoint {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
  /** Barra sinalizada como suspeita. O valor original é sempre preservado. */
  anomaly?: boolean;
}

export interface HistoryResponse extends ApiResponseMeta {
  symbol: string;
  range: string;
  interval: string;
  candles: CandlePoint[];
  /** Quantidade de barras sinalizadas como suspeitas (valores mantidos). */
  anomalyCount: number;
  updatedAt: string;
  source: "brapi" | "yahoo" | "bcb" | "cepea-db" | "unavailable";
  warning?: string;
}

/**
 * Histórico físico do CEPEA/ESALQ armazenado no banco próprio (schema dynamics_trade).
 * Valores em R$ por unidade comercial da fonte (ex.: saca 60 kg). Sem conversão de câmbio.
 */
export interface CepeaHistoryResponse extends ApiResponseMeta {
  indicatorId: string;
  unit: string;
  candles: CandlePoint[];
  firstDate: string | null;
  lastDate: string | null;
  observations: number;
  source: "cepea-db" | "unavailable";
  updatedAt: string;
  warning?: string;
}

export type SortField =
  | "symbol"
  | "price"
  | "changeDay"
  | "changeWeek"
  | "changeMonth"
  | "changeYear"
  | "volume";

export type SortDirection = "asc" | "desc";

export interface MarketStatus {
  isOpen: boolean;
  label: string;
  detail: string;
}

export interface SelectedAssetInfo {
  symbol: string;
  title: string;
  subtitle: string;
  precision: number;
  currencyPrefix: string;
  isUsdCommodity?: boolean;
  /** Preenchido quando o usuário seleciona um indicador físico na aba Mercado Brasileiro (CEPEA). */
  cepeaIndicator?: CepeaIndicator;
}

export interface MacroIndicator {
  id: string;
  label: string;
  value: number;
  unit: "%" | "BRL";
  reference: string;
  source: string;
  updatedAt: string;
  status: DataStatus;
}

export interface MacroResponse extends ApiResponseMeta {
  indicators: MacroIndicator[];
  updatedAt: string;
  source: "bcb" | "unavailable";
  warning?: string;
}

export type EconomicEventCategory =
  | "juros"
  | "inflacao"
  | "agro"
  | "energia"
  | "macro";

export type EconomicEventImpact = "alto" | "medio";

export interface EconomicEvent {
  id: string;
  title: string;
  institution: string;
  country: "BR" | "US";
  category: EconomicEventCategory;
  impact: EconomicEventImpact;
  dateIso: string;
  timeLabel: string;
  /** api = API oficial em tempo de consulta; confirmed = calendário oficial divulgado; recurring = recorrência semanal. */
  sourceType: "api" | "confirmed" | "recurring";
  url?: string;
}

export interface CalendarResponse extends ApiResponseMeta {
  events: EconomicEvent[];
  updatedAt: string;
  source: "ibge+schedule" | "schedule" | "unavailable";
  warning?: string;
}

export type NewsTopic = "Câmbio" | "Juros" | "Agro" | "Energia" | "Macro";

export interface NewsItem {
  id: string;
  title: string;
  source: string;
  topic: NewsTopic;
  publishedAt: string;
  url: string;
}

export interface NewsResponse extends ApiResponseMeta {
  items: NewsItem[];
  updatedAt: string;
  source: "rss+ibge" | "rss" | "ibge" | "unavailable";
  warning?: string;
}

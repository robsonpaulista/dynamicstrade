import type {
  CalendarResponse,
  CepeaHistoryResponse,
  CommoditiesResponse,
  FxResponse,
  HistoryResponse,
  MacroResponse,
  NewsResponse,
  QuotesResponse,
} from "@/lib/types";

export async function getFxRates(signal?: AbortSignal): Promise<FxResponse> {
  const response = await fetch("/api/fx", { cache: "no-store", signal });
  if (!response.ok) {
    throw new Error(`Falha ao carregar câmbio (HTTP ${response.status})`);
  }
  return (await response.json()) as FxResponse;
}

export async function getMarketQuotes(
  symbols: readonly string[],
  signal?: AbortSignal
): Promise<QuotesResponse> {
  const query = encodeURIComponent(symbols.join(","));
  const response = await fetch(`/api/quotes?symbols=${query}`, {
    cache: "no-store",
    signal,
  });
  if (!response.ok) {
    throw new Error(`Falha ao carregar cotações (HTTP ${response.status})`);
  }
  return (await response.json()) as QuotesResponse;
}

export async function getCommodities(
  signal?: AbortSignal
): Promise<CommoditiesResponse> {
  const response = await fetch("/api/commodities", {
    cache: "no-store",
    signal,
  });
  if (!response.ok) {
    throw new Error(`Falha ao carregar commodities (HTTP ${response.status})`);
  }
  return (await response.json()) as CommoditiesResponse;
}

export async function getSymbolHistory(
  symbol: string,
  range = "3mo",
  interval = "1d",
  signal?: AbortSignal
): Promise<HistoryResponse> {
  const params = new URLSearchParams({ symbol, range, interval });
  const response = await fetch(`/api/history?${params.toString()}`, {
    cache: "no-store",
    signal,
  });
  if (!response.ok) {
    throw new Error(
      `Falha ao carregar histórico de ${symbol} (HTTP ${response.status})`
    );
  }
  return (await response.json()) as HistoryResponse;
}

export async function getCepeaMilhoHistory(
  signal?: AbortSignal
): Promise<CepeaHistoryResponse> {
  const response = await fetch("/api/cepea/milho", {
    cache: "no-store",
    signal,
  });
  if (!response.ok) {
    throw new Error(
      `Falha ao carregar histórico CEPEA do Milho (HTTP ${response.status})`
    );
  }
  return (await response.json()) as CepeaHistoryResponse;
}

export async function getMacroIndicators(
  signal?: AbortSignal
): Promise<MacroResponse> {
  const response = await fetch("/api/macro", { cache: "no-store", signal });
  if (!response.ok) {
    throw new Error(
      `Falha ao carregar indicadores macro (HTTP ${response.status})`
    );
  }
  return (await response.json()) as MacroResponse;
}

export async function getEconomicCalendar(
  signal?: AbortSignal
): Promise<CalendarResponse> {
  const response = await fetch("/api/calendar", { cache: "no-store", signal });
  if (!response.ok) {
    throw new Error(
      `Falha ao carregar agenda econômica (HTTP ${response.status})`
    );
  }
  return (await response.json()) as CalendarResponse;
}

export async function getMarketNews(
  signal?: AbortSignal
): Promise<NewsResponse> {
  const response = await fetch("/api/news", { cache: "no-store", signal });
  if (!response.ok) {
    throw new Error(`Falha ao carregar notícias (HTTP ${response.status})`);
  }
  return (await response.json()) as NewsResponse;
}

export interface FeijaoImportEntryPayload {
  indicatorId: string;
  priceDate: string;
  priceBrl: number;
  sourceFile?: string;
}

export interface FeijaoImportApiResponse {
  ok: boolean;
  saved?: number;
  dates?: string[];
  error?: string;
}

export async function importCepeaFeijaoEntries(
  entries: readonly FeijaoImportEntryPayload[]
): Promise<FeijaoImportApiResponse> {
  const response = await fetch("/api/cepea/feijao/import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ entries }),
  });

  const data = (await response.json()) as FeijaoImportApiResponse;
  if (!response.ok || !data.ok) {
    throw new Error(data.error ?? `Falha ao salvar cotações (HTTP ${response.status})`);
  }
  return data;
}

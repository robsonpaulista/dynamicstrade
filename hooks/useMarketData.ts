"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getB3MarketStatus } from "@/lib/format";
import type {
  ApiResponseMeta,
  CepeaIndicator,
  CommodityQuote,
  FxRate,
  HistoryResponse,
  IndexQuote,
  MarketStatus,
  StockQuote,
} from "@/lib/types";
import {
  getCommodities,
  getFxRates,
  getMarketQuotes,
  getSymbolHistory,
} from "@/services/marketService";

/** Câmbio e commodities globais negociam fora do pregão da B3. */
const GLOBAL_POLL_INTERVAL_MS = 15_000;
/** Ações brasileiras só mudam durante o pregão da B3. */
const QUOTES_POLL_INTERVAL_MS = 12_000;

export interface SourceMeta extends ApiResponseMeta {
  sourceLabel: string;
}

interface UseMarketDataParams {
  symbols: readonly string[];
  primaryChartSymbol: string;
  secondaryChartSymbol: string;
  range: string;
}

export interface UseMarketDataResult {
  fxRates: FxRate[];
  quotes: StockQuote[];
  indices: IndexQuote[];
  commodities: CommodityQuote[];
  cepea: CepeaIndicator[];
  fxMeta: SourceMeta | null;
  quotesMeta: SourceMeta | null;
  commoditiesMeta: SourceMeta | null;
  primaryHistory: HistoryResponse | null;
  secondaryHistory: HistoryResponse | null;
  usdHistory: HistoryResponse | null;
  lastUpdatedAt: string | null;
  latestQuoteAt: string | null;
  secondsAgo: number;
  marketStatus: MarketStatus;
  isLoading: boolean;
  isRefreshing: boolean;
  warning: string | null;
  refreshNow: () => Promise<void>;
}

function formatSourceLabel(source: string): string {
  switch (source) {
    case "awesomeapi":
      return "AwesomeAPI";
    case "yahoo":
      return "Yahoo Finance";
    case "brapi":
      return "brapi.dev";
    default:
      return "Indisponível";
  }
}

export function useMarketData({
  symbols,
  primaryChartSymbol,
  secondaryChartSymbol,
  range,
}: UseMarketDataParams): UseMarketDataResult {
  const [fxRates, setFxRates] = useState<FxRate[]>([]);
  const [quotes, setQuotes] = useState<StockQuote[]>([]);
  const [indices, setIndices] = useState<IndexQuote[]>([]);
  const [commodities, setCommodities] = useState<CommodityQuote[]>([]);
  const [cepea, setCepea] = useState<CepeaIndicator[]>([]);
  const [fxMeta, setFxMeta] = useState<SourceMeta | null>(null);
  const [quotesMeta, setQuotesMeta] = useState<SourceMeta | null>(null);
  const [commoditiesMeta, setCommoditiesMeta] = useState<SourceMeta | null>(null);
  const [primaryHistory, setPrimaryHistory] = useState<HistoryResponse | null>(null);
  const [secondaryHistory, setSecondaryHistory] = useState<HistoryResponse | null>(null);
  const [usdHistory, setUsdHistory] = useState<HistoryResponse | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const [latestQuoteAt, setLatestQuoteAt] = useState<string | null>(null);
  const [secondsAgo, setSecondsAgo] = useState<number>(0);
  const [marketStatus, setMarketStatus] = useState<MarketStatus>(() =>
    getB3MarketStatus()
  );
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [fxWarning, setFxWarning] = useState<string | null>(null);
  const [quotesWarning, setQuotesWarning] = useState<string | null>(null);
  const [commoditiesWarning, setCommoditiesWarning] = useState<string | null>(null);

  const symbolsKey = symbols.join(",");
  const isMountedRef = useRef<boolean>(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadFx = useCallback(async (): Promise<void> => {
    try {
      const fxResult = await getFxRates();
      if (!isMountedRef.current) return;
      setFxRates(fxResult.rates);
      setFxMeta({
        status: fxResult.status,
        freshness: fxResult.freshness,
        fromCache: fxResult.fromCache,
        requested: fxResult.requested,
        received: fxResult.received,
        missing: fxResult.missing,
        sourceLabel: formatSourceLabel(fxResult.source),
      });
      setFxWarning(fxResult.warning ?? null);
      setLastUpdatedAt(new Date().toISOString());
      setSecondsAgo(0);
      const usdTs = fxResult.rates[0]?.timestamp;
      if (usdTs) {
        setLatestQuoteAt(usdTs);
      }
    } catch (error) {
      if (!isMountedRef.current) return;
      const message =
        error instanceof Error ? error.message : "Erro ao atualizar câmbio";
      setFxWarning(`Câmbio indisponível (${message}). Mantendo último valor.`);
    }
  }, []);

  const loadCommodities = useCallback(async (): Promise<void> => {
    try {
      const commResult = await getCommodities();
      if (!isMountedRef.current) return;
      setCommodities(commResult.commodities);
      setCepea(commResult.cepea ?? []);
      setCommoditiesMeta({
        status: commResult.status,
        freshness: commResult.freshness,
        fromCache: commResult.fromCache,
        requested: commResult.requested,
        received: commResult.received,
        missing: commResult.missing,
        sourceLabel: formatSourceLabel(commResult.source),
      });
      setCommoditiesWarning(commResult.warning ?? null);
      setLastUpdatedAt(new Date().toISOString());
      setSecondsAgo(0);
    } catch (error) {
      if (!isMountedRef.current) return;
      const message =
        error instanceof Error ? error.message : "Erro ao atualizar commodities";
      setCommoditiesWarning(`Commodities indisponíveis (${message}).`);
    }
  }, []);

  const loadQuotes = useCallback(async (): Promise<void> => {
    try {
      const symbolList = symbolsKey.split(",").filter(Boolean);
      const quotesResult = await getMarketQuotes(symbolList);
      if (!isMountedRef.current) return;
      setQuotes(quotesResult.quotes);
      setIndices(quotesResult.indices);
      setQuotesMeta({
        status: quotesResult.status,
        freshness: quotesResult.freshness,
        fromCache: quotesResult.fromCache,
        requested: quotesResult.requested,
        received: quotesResult.received,
        missing: quotesResult.missing,
        sourceLabel: formatSourceLabel(quotesResult.source),
      });
      setLastUpdatedAt(new Date().toISOString());
      setSecondsAgo(0);
      setQuotesWarning(quotesResult.warning ?? null);
      const quoteTs = quotesResult.quotes[0]?.updatedAt;
      if (quoteTs) {
        setLatestQuoteAt((prev) => {
          if (!prev) return quoteTs;
          return new Date(quoteTs).getTime() > new Date(prev).getTime()
            ? quoteTs
            : prev;
        });
      }
    } catch (error) {
      if (!isMountedRef.current) return;
      const message =
        error instanceof Error ? error.message : "Erro ao atualizar cotações";
      setQuotesWarning(`Cotações indisponíveis (${message}). Mantendo último valor.`);
    }
  }, [symbolsKey]);

  const refreshNow = useCallback(async (): Promise<void> => {
    setIsRefreshing(true);
    try {
      await Promise.all([loadFx(), loadQuotes(), loadCommodities()]);
    } finally {
      if (isMountedRef.current) {
        setIsLoading(false);
        setIsRefreshing(false);
        setMarketStatus(getB3MarketStatus());
      }
    }
  }, [loadFx, loadQuotes, loadCommodities]);

  // Carga inicial
  useEffect(() => {
    void refreshNow();
  }, [refreshNow]);

  // Polling de câmbio e commodities globais (sempre ativo com aba visível)
  useEffect(() => {
    const intervalId = window.setInterval(() => {
      if (document.hidden) return;
      void loadFx();
      void loadCommodities();
    }, GLOBAL_POLL_INTERVAL_MS);

    return () => window.clearInterval(intervalId);
  }, [loadFx, loadCommodities]);

  // Polling das ações B3 (somente com B3 aberta e aba visível)
  useEffect(() => {
    const intervalId = window.setInterval(() => {
      const currentStatus = getB3MarketStatus();
      setMarketStatus(currentStatus);

      if (document.hidden || !currentStatus.isOpen) return;
      void loadQuotes();
    }, QUOTES_POLL_INTERVAL_MS);

    const handleVisibilityChange = (): void => {
      if (document.hidden) return;
      void loadFx();
      void loadCommodities();
      if (getB3MarketStatus().isOpen) {
        void loadQuotes();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [loadFx, loadCommodities, loadQuotes]);

  // Contador "Sync há Xs"
  useEffect(() => {
    if (!lastUpdatedAt) return;
    const timerId = window.setInterval(() => {
      const diff = Math.max(
        0,
        Math.floor((Date.now() - new Date(lastUpdatedAt).getTime()) / 1000)
      );
      setSecondsAgo(diff);
    }, 1000);

    return () => window.clearInterval(timerId);
  }, [lastUpdatedAt]);

  // Histórico do gráfico principal (CEPEA:77 e Feijão 901–903 usam histórico próprio no banco; demais CEPEA são pontuais)
  useEffect(() => {
    const cepeaWithDbHistory = new Set([
      "CEPEA:77",
      "CEPEA:901",
      "CEPEA:902",
      "CEPEA:903",
    ]);
    if (
      primaryChartSymbol.startsWith("CEPEA:") &&
      !cepeaWithDbHistory.has(primaryChartSymbol) &&
      !primaryChartSymbol.startsWith("CEPEA:DB:")
    ) {
      setPrimaryHistory(null);
      return;
    }
    const controller = new AbortController();
    getSymbolHistory(primaryChartSymbol, range, "1d", controller.signal)
      .then((res) => {
        if (isMountedRef.current) {
          setPrimaryHistory(res);
        }
      })
      .catch(() => {
        // Mantém o gráfico anterior em caso de abort/erro transitório
      });

    return () => controller.abort();
  }, [primaryChartSymbol, range]);

  // Histórico do gráfico secundário
  useEffect(() => {
    const controller = new AbortController();
    getSymbolHistory(secondaryChartSymbol, range, "1d", controller.signal)
      .then((res) => {
        if (isMountedRef.current) {
          setSecondaryHistory(res);
          if (secondaryChartSymbol === "BRL=X") {
            setUsdHistory(res);
          }
        }
      })
      .catch(() => {
        // Mantém o gráfico anterior em caso de abort/erro transitório
      });

    return () => controller.abort();
  }, [secondaryChartSymbol, range]);

  // Histórico do USD/BRL para cálculo de impacto combinado quando o 2º gráfico não é USD/BRL
  useEffect(() => {
    if (secondaryChartSymbol === "BRL=X") return;
    const controller = new AbortController();
    getSymbolHistory("BRL=X", range, "1d", controller.signal)
      .then((res) => {
        if (isMountedRef.current) {
          setUsdHistory(res);
        }
      })
      .catch(() => {
        // Ignora erro transitório
      });

    return () => controller.abort();
  }, [secondaryChartSymbol, range]);

  const warning =
    [fxWarning, quotesWarning, commoditiesWarning]
      .filter((w): w is string => Boolean(w))
      .join(" • ") || null;

  return {
    fxRates,
    quotes,
    indices,
    commodities,
    cepea,
    fxMeta,
    quotesMeta,
    commoditiesMeta,
    primaryHistory,
    secondaryHistory,
    usdHistory,
    lastUpdatedAt,
    latestQuoteAt,
    secondsAgo,
    marketStatus,
    isLoading,
    isRefreshing,
    warning,
    refreshNow,
  };
}

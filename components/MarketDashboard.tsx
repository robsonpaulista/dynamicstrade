"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, ArrowUpRight, BarChart3, Calculator, CalendarRange, X } from "lucide-react";
import { useEconomicIntelligence } from "@/hooks/useEconomicIntelligence";
import { useMarketData } from "@/hooks/useMarketData";
import {
  convertUsdToBrUnit,
  getCommodityBrUnit,
  getHistoryToBrUnitUsdFactor,
} from "@/lib/commodityUnits";
import { formatBRL, formatPercent, getChangeColorClass } from "@/lib/format";
import { convertCandlesToHistoricalBrl } from "@/lib/seasonality";
import type { SelectedAssetInfo } from "@/lib/types";
import { DEFAULT_WATCHLIST } from "@/lib/watchlist";
import { CommodityFxImpactCard } from "./CommodityFxImpactCard";
import { FxSimulator } from "./FxSimulator";
import { MarketRadar } from "./MarketRadar";
import { SeasonalityPanel } from "./SeasonalityPanel";
import { SmartChart } from "./SmartChart";
import { StrategicHeader } from "./StrategicHeader";
import { WatchlistTable } from "./WatchlistTable";

const RANGE_OPTIONS = [
  { value: "5d", label: "5D" },
  { value: "1mo", label: "1M" },
  { value: "3mo", label: "3M" },
  { value: "6mo", label: "6M" },
  { value: "1y", label: "1A" },
  { value: "5y", label: "5A" },
] as const;

const SECONDARY_BENCHMARKS: readonly SelectedAssetInfo[] = [
  {
    symbol: "BRL=X",
    title: "USD/BRL",
    subtitle: "Dólar Comercial",
    precision: 4,
    currencyPrefix: "R$ ",
  },
  {
    symbol: "BOVA11",
    title: "BOVA11",
    subtitle: "ETF Ibovespa (B3)",
    precision: 2,
    currencyPrefix: "R$ ",
  },
  {
    symbol: "BZ=F",
    title: "BRENT",
    subtitle: "Petróleo Brent (barril)",
    precision: 2,
    currencyPrefix: "US$ ",
  },
  {
    symbol: "ZS=F",
    title: "SOJA",
    subtitle: "Soja · Chicago (bushel)",
    precision: 2,
    currencyPrefix: "US$ ",
  },
  {
    symbol: "GC=F",
    title: "OURO",
    subtitle: "Ouro · onça troy",
    precision: 2,
    currencyPrefix: "US$ ",
  },
];

type RightPanelMode = "charts" | "simulator" | "seasonality";

export function MarketDashboard() {
  const [selectedAsset, setSelectedAsset] = useState<SelectedAssetInfo>({
    symbol: DEFAULT_WATCHLIST[0] ?? "PETR4",
    title: DEFAULT_WATCHLIST[0] ?? "PETR4",
    subtitle: "Petrobras PN",
    precision: 2,
    currencyPrefix: "R$ ",
  });
  const [secondaryAsset, setSecondaryAsset] = useState<SelectedAssetInfo>(
    SECONDARY_BENCHMARKS[0]!
  );
  const [range, setRange] = useState<string>("3mo");
  const [rightMode, setRightMode] = useState<RightPanelMode>("charts");
  const [commodityChartCurrency, setCommodityChartCurrency] = useState<
    "brl" | "usd"
  >("brl");
  const [tvModeEnabled, setTvModeEnabled] = useState<boolean>(true);
  const [dismissedWarning, setDismissedWarning] = useState<string | null>(null);

  const {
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
  } = useMarketData({
    symbols: DEFAULT_WATCHLIST,
    primaryChartSymbol: selectedAsset.symbol,
    secondaryChartSymbol: secondaryAsset.symbol,
    range,
  });

  const { macro, calendar, news } = useEconomicIntelligence();

  // Sem valor padrão: se o dólar estiver indisponível, referência fica nula (nada é simulado).
  const usdBrl = fxRates.find((r) => r.code === "USD-BRL")?.bid ?? null;
  const activeRangeLabel =
    RANGE_OPTIONS.find((opt) => opt.value === range)?.label ?? range;

  const selectedBrUnit = useMemo(
    () =>
      selectedAsset.isUsdCommodity
        ? getCommodityBrUnit(selectedAsset.symbol)
        : null,
    [selectedAsset]
  );

  const primaryChartCandles = useMemo(() => {
    const base = primaryHistory?.candles ?? [];
    if (
      selectedAsset.isUsdCommodity &&
      commodityChartCurrency === "brl" &&
      (usdHistory?.candles.length ?? 0) > 0
    ) {
      const factor = getHistoryToBrUnitUsdFactor(selectedAsset.symbol);
      return convertCandlesToHistoricalBrl(
        base,
        usdHistory?.candles ?? [],
        factor
      );
    }
    return base;
  }, [
    primaryHistory,
    usdHistory,
    selectedAsset,
    commodityChartCurrency,
  ]);

  const isPrimaryInBrl =
    Boolean(selectedAsset.isUsdCommodity) &&
    commodityChartCurrency === "brl" &&
    (usdHistory?.candles.length ?? 0) > 0;

  const primaryChartSubtitle = isPrimaryInBrl
    ? `${selectedAsset.subtitle} · R$/${selectedBrUnit?.brUnit ?? "unid."} (câmbio histórico)`
    : selectedAsset.subtitle;

  const primaryChartPrefix = isPrimaryInBrl
    ? "R$ "
    : selectedAsset.currencyPrefix;

  const isCepeaWithHistory = selectedAsset.cepeaIndicator?.id === 77;

  const primaryOriginBadge = isCepeaWithHistory
    ? "Brasil · CEPEA"
    : selectedAsset.isUsdCommodity
      ? "Referência internacional"
      : selectedAsset.symbol.startsWith("BCB:")
        ? "Banco Central"
        : undefined;

  // Comparativo indicativo: CEPEA físico vs. Bolsa internacional convertida (apenas unidades compatíveis)
  const cepeaBasisComparison = useMemo(() => {
    if (!selectedAsset.isUsdCommodity || usdBrl === null || usdBrl <= 0) {
      return null;
    }
    const sym = selectedAsset.symbol.toUpperCase();
    // Exclui BZ=F (Petróleo barril vs. Etanol litro não são comparáveis diretamente)
    if (sym === "BZ=F") return null;

    const cepeaMatch = cepea.find(
      (c) => c.relatedSymbol?.toUpperCase() === sym && c.valueBrl > 0
    );
    const intlMatch = commodities.find(
      (c) => c.symbol.toUpperCase() === sym && c.priceUsd > 0
    );
    if (!cepeaMatch || !intlMatch) return null;

    const brConverted = convertUsdToBrUnit(sym, intlMatch.priceUsd, usdBrl);
    if (!brConverted || brConverted.valueBrl <= 0) return null;

    const diffPct = Number(
      (
        ((cepeaMatch.valueBrl - brConverted.valueBrl) / brConverted.valueBrl) *
        100
      ).toFixed(2)
    );

    return {
      cepeaName: cepeaMatch.name,
      cepeaPrice: cepeaMatch.valueBrl,
      cepeaDate: cepeaMatch.date,
      exchange: intlMatch.exchange,
      convertedPrice: brConverted.valueBrl,
      brUnit: brConverted.brUnit,
      diffPct,
    };
  }, [selectedAsset, cepea, commodities, usdBrl]);

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden bg-black text-zinc-100 flex flex-col">
      <StrategicHeader
        fxRates={fxRates}
        indices={indices}
        commodities={commodities}
        fxMeta={fxMeta}
        quotesMeta={quotesMeta}
        commoditiesMeta={commoditiesMeta}
        marketStatus={marketStatus}
        latestQuoteAt={latestQuoteAt}
        secondsAgo={secondsAgo}
        isRefreshing={isRefreshing}
        tvModeEnabled={tvModeEnabled}
        onToggleTvMode={() => setTvModeEnabled((prev) => !prev)}
        onRefresh={() => {
          void refreshNow();
        }}
        onSelectAsset={(asset) => {
          setSelectedAsset(asset);
          setRightMode("charts");
        }}
      />

      {warning && dismissedWarning !== warning && (
        <div className="px-3 py-1.5 bg-amber-500/10 border-b border-amber-500/30 text-amber-300 text-xs flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate" title={warning}>
              {warning}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setDismissedWarning(warning)}
            title="Recolher aviso (a indicação permanece no Radar)"
            aria-label="Recolher aviso"
            className="p-0.5 rounded hover:bg-amber-500/20 text-amber-300/80 hover:text-amber-200 cursor-pointer shrink-0"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <main className="flex-1 min-h-0 p-2 flex flex-col gap-2">
        <div className="shrink-0">
          <MarketRadar
            fxRates={fxRates}
            indices={indices}
            commodities={commodities}
            quotes={quotes}
            fxMeta={fxMeta}
            quotesMeta={quotesMeta}
            commoditiesMeta={commoditiesMeta}
            lastUpdatedAt={lastUpdatedAt}
            macro={macro}
            calendar={calendar}
            news={news}
            tvModeEnabled={tvModeEnabled}
            onSelectAsset={(asset) => {
              setSelectedAsset(asset);
              setRightMode("charts");
              if (asset.symbol.startsWith("BCB:") && range === "5d") {
                setRange("1y");
              }
            }}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 flex-1 min-h-0">
          {/* Coluna esquerda (~58% ≈ 7/12) */}
          <div className="lg:col-span-7 min-h-[480px] lg:min-h-0 lg:h-full">
            <WatchlistTable
              quotes={quotes}
              commodities={commodities}
              cepea={cepea}
              fxRates={fxRates}
              indices={indices}
              usdBrlRate={usdBrl}
              selectedSymbol={selectedAsset.symbol}
              isLoading={isLoading}
              tvModeEnabled={tvModeEnabled}
              onSelectAsset={(asset) => {
                setSelectedAsset(asset);
                setRightMode("charts");
              }}
            />
          </div>

          {/* Coluna direita (~42% ≈ 5/12) */}
          <div className="lg:col-span-5 flex flex-col gap-2 lg:min-h-0 lg:h-full">
            <div className="flex flex-wrap items-center justify-between gap-2 px-2 py-1 border border-zinc-800 bg-zinc-950 rounded-sm text-xs shrink-0">
              <div className="inline-flex rounded-xs border border-zinc-800 bg-zinc-900 p-0.5">
                <button
                  type="button"
                  onClick={() => setRightMode("charts")}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-xs text-[11px] font-medium transition-colors cursor-pointer ${
                    rightMode === "charts"
                      ? "bg-amber-500 text-zinc-950 font-semibold"
                      : "text-zinc-400 hover:text-zinc-100"
                  }`}
                >
                  <BarChart3 className="h-3 w-3" />
                  Gráficos
                </button>
                <button
                  type="button"
                  onClick={() => setRightMode("simulator")}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-xs text-[11px] font-medium transition-colors cursor-pointer ${
                    rightMode === "simulator"
                      ? "bg-amber-500 text-zinc-950 font-semibold"
                      : "text-zinc-400 hover:text-zinc-100"
                  }`}
                >
                  <Calculator className="h-3 w-3" />
                  Simulador Cambial
                </button>
                <button
                  type="button"
                  onClick={() => setRightMode("seasonality")}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-xs text-[11px] font-medium transition-colors cursor-pointer ${
                    rightMode === "seasonality"
                      ? "bg-amber-500 text-zinc-950 font-semibold"
                      : "text-zinc-400 hover:text-zinc-100"
                  }`}
                >
                  <CalendarRange className="h-3 w-3" />
                  Sazonalidade
                </button>
              </div>

              {rightMode === "charts" && (
                <div className="flex items-center gap-1 font-mono">
                  {RANGE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setRange(opt.value)}
                      className={`px-1.5 py-0.5 rounded-xs text-[11px] transition-colors cursor-pointer ${
                        range === opt.value
                          ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                          : "text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {rightMode === "charts" ? (
              <>
                {selectedAsset.isUsdCommodity && (
                  <CommodityFxImpactCard
                    commodityTitle={selectedAsset.title}
                    rangeLabel={activeRangeLabel}
                    commodityCandles={primaryHistory?.candles ?? []}
                    usdCandles={usdHistory?.candles ?? []}
                  />
                )}

                {selectedAsset.cepeaIndicator && !isCepeaWithHistory ? (
                  <section className="flex-1 min-h-0 flex flex-col justify-between border border-zinc-800 bg-zinc-950 rounded-sm overflow-hidden p-3 gap-2">
                    <div className="flex items-start justify-between gap-2 border-b border-zinc-800/80 pb-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-100 truncate">
                            {selectedAsset.cepeaIndicator.name}
                          </h3>
                          <span className="text-[9.5px] font-semibold uppercase tracking-wider px-1.5 py-0.2 rounded border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 shrink-0">
                            Mercado Brasileiro · CEPEA
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-400 mt-0.5">
                          Indicador físico nacional ({selectedAsset.cepeaIndicator.unit}) · Ref.{" "}
                          {selectedAsset.cepeaIndicator.date}
                        </p>
                      </div>
                      <div className="text-right font-mono shrink-0">
                        <div className="text-[9.5px] uppercase text-zinc-500">
                          Preço físico
                        </div>
                        <div className="text-base font-bold text-zinc-100">
                          {selectedAsset.cepeaIndicator.currencySymbol}{" "}
                          {selectedAsset.cepeaIndicator.value.toLocaleString("pt-BR", {
                            minimumFractionDigits:
                              selectedAsset.cepeaIndicator.value < 10 ? 4 : 2,
                            maximumFractionDigits:
                              selectedAsset.cepeaIndicator.value < 10 ? 4 : 2,
                          })}
                        </div>
                      </div>
                    </div>

                    <div className="text-[11.5px] text-zinc-400 leading-relaxed">
                      A integração atual via widget público do CEPEA fornece
                      apenas o indicador pontual do dia (sem série histórica
                      integrada). Para evitar confusão, o painel não substitui
                      automaticamente o preço físico brasileiro pelo histórico da
                      bolsa internacional.
                    </div>

                    {selectedAsset.cepeaIndicator.relatedSymbol && (() => {
                      const relSym = selectedAsset.cepeaIndicator.relatedSymbol;
                      const match = commodities.find((c) => c.symbol === relSym);
                      if (!match) return null;
                      return (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-800/80">
                          <span className="text-[11px] text-zinc-500">
                            Deseja analisar o histórico da bolsa externa?
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedAsset({
                                symbol: match.symbol,
                                title: match.displayCode,
                                subtitle: `${match.name} · ${match.exchange} (${match.unit})`,
                                precision: 2,
                                currencyPrefix:
                                  match.currency === "USc" ? "US¢ " : "US$ ",
                                isUsdCommodity: true,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xs border border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 text-[11px] font-medium cursor-pointer transition-colors"
                          >
                            Abrir referência internacional ({match.exchange})
                            <ArrowUpRight className="h-3 w-3" />
                          </button>
                        </div>
                      );
                    })()}
                  </section>
                ) : (
                <SmartChart
                  title={selectedAsset.title}
                  originBadge={primaryOriginBadge}
                  subtitle={primaryChartSubtitle}
                  subHeader={
                    cepeaBasisComparison ? (
                      <div
                        title={`Comparativo indicativo entre ${cepeaBasisComparison.cepeaName} (CEPEA ${cepeaBasisComparison.cepeaDate}) e ${cepeaBasisComparison.exchange} convertido para R$/${cepeaBasisComparison.brUnit}. Não inclui frete, prêmio portuário ou tributos.`}
                        className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-1 bg-zinc-900/40 border-b border-zinc-800/80 text-[10.5px] font-mono shrink-0"
                      >
                        <span className="text-zinc-400">
                          CEPEA · Físico:{" "}
                          <strong className="text-zinc-100">
                            {formatBRL(cepeaBasisComparison.cepeaPrice)}
                          </strong>
                        </span>
                        <span className="text-zinc-400">
                          {cepeaBasisComparison.exchange} · Convertido:{" "}
                          <strong className="text-zinc-200">
                            {formatBRL(cepeaBasisComparison.convertedPrice)}
                          </strong>
                        </span>
                        <span className="text-zinc-400">
                          Diferencial indicativo:{" "}
                          <strong
                            className={getChangeColorClass(
                              cepeaBasisComparison.diffPct
                            )}
                          >
                            {formatPercent(cepeaBasisComparison.diffPct)}
                          </strong>
                        </span>
                      </div>
                    ) : undefined
                  }
                  candles={primaryChartCandles}
                  anomalyCount={primaryHistory?.anomalyCount ?? 0}
                  historyWarning={primaryHistory?.warning}
                  precision={selectedAsset.precision}
                  currencyPrefix={primaryChartPrefix}
                  className="flex-1 min-h-0"
                  headerRight={
                    isCepeaWithHistory &&
                    selectedAsset.cepeaIndicator?.relatedSymbol ? (
                      (() => {
                        const relSym =
                          selectedAsset.cepeaIndicator.relatedSymbol;
                        const match = commodities.find(
                          (c) => c.symbol === relSym
                        );
                        if (!match) return undefined;
                        return (
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedAsset({
                                symbol: match.symbol,
                                title: match.displayCode,
                                subtitle: `${match.name} · ${match.exchange} (${match.unit})`,
                                precision: 2,
                                currencyPrefix:
                                  match.currency === "USc" ? "US¢ " : "US$ ",
                                isUsdCommodity: true,
                              })
                            }
                            title={`Abrir referência internacional (${match.exchange})`}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-xs border border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-amber-500/40 hover:text-amber-300 text-[10px] font-mono cursor-pointer transition-colors"
                          >
                            {match.exchange}
                            <ArrowUpRight className="h-3 w-3" />
                          </button>
                        );
                      })()
                    ) : selectedAsset.isUsdCommodity ? (
                      <div className="inline-flex rounded-xs border border-zinc-800 bg-zinc-950 p-0.5 text-[10px] font-mono">
                        <button
                          type="button"
                          onClick={() => setCommodityChartCurrency("brl")}
                          title={
                            selectedBrUnit
                              ? `Converter pelo USD/BRL de cada data para R$/${selectedBrUnit.brUnit}`
                              : "Converter para R$ histórico"
                          }
                          className={`px-1.5 py-0.5 rounded-xs cursor-pointer transition-colors ${
                            commodityChartCurrency === "brl"
                              ? "bg-amber-500 text-zinc-950 font-semibold"
                              : "text-zinc-400 hover:text-zinc-200"
                          }`}
                        >
                          {selectedBrUnit ? `R$/${selectedBrUnit.brUnit}` : "R$"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setCommodityChartCurrency("usd")}
                          title="Exibir na moeda e unidade original da bolsa"
                          className={`px-1.5 py-0.5 rounded-xs cursor-pointer transition-colors ${
                            commodityChartCurrency === "usd"
                              ? "bg-amber-500 text-zinc-950 font-semibold"
                              : "text-zinc-400 hover:text-zinc-200"
                          }`}
                        >
                          US$
                        </button>
                      </div>
                    ) : undefined
                  }
                />
                )}

                <SmartChart
                  title={secondaryAsset.title}
                  subtitle={secondaryAsset.subtitle}
                  candles={secondaryHistory?.candles ?? []}
                  anomalyCount={secondaryHistory?.anomalyCount ?? 0}
                  historyWarning={secondaryHistory?.warning}
                  precision={secondaryAsset.precision}
                  currencyPrefix={secondaryAsset.currencyPrefix}
                  className="flex-1 min-h-0"
                  headerRight={
                    <select
                      aria-label="Selecionar referência do segundo gráfico"
                      value={secondaryAsset.symbol}
                      onChange={(e) => {
                        const found = SECONDARY_BENCHMARKS.find(
                          (b) => b.symbol === e.target.value
                        );
                        if (found) setSecondaryAsset(found);
                      }}
                      className="bg-zinc-950 border border-zinc-800 rounded-xs px-1.5 py-0.5 text-[10px] font-mono text-zinc-300 focus:outline-none focus:border-amber-500/60 cursor-pointer"
                    >
                      {SECONDARY_BENCHMARKS.map((b) => (
                        <option key={b.symbol} value={b.symbol}>
                          {b.title}
                        </option>
                      ))}
                    </select>
                  }
                />
              </>
            ) : rightMode === "simulator" ? (
              <div className="flex-1 min-h-0">
                <FxSimulator referenceUsdBrl={usdBrl} />
              </div>
            ) : (
              <SeasonalityPanel asset={selectedAsset} />
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Pause, Play, Search, Upload } from "lucide-react";
import { StatusDot } from "./StatusDot";
import { convertUsdToBrUnit } from "@/lib/commodityUnits";
import {
  formatBRL,
  formatFx,
  formatPercent,
  formatPoints,
  formatUSD,
  formatUSc,
  formatVolume,
  getChangeColorClass,
} from "@/lib/format";
import type {
  AssetCategory,
  CepeaIndicator,
  CommodityQuote,
  FxRate,
  IndexQuote,
  SelectedAssetInfo,
  SortDirection,
  SortField,
  StockQuote,
} from "@/lib/types";

type CommoditySubTab = "brasil" | "internacional";

interface WatchlistTableProps {
  quotes: StockQuote[];
  commodities: CommodityQuote[];
  cepea: CepeaIndicator[];
  fxRates: FxRate[];
  indices: IndexQuote[];
  usdBrlRate: number | null;
  selectedSymbol: string;
  isLoading: boolean;
  tvModeEnabled?: boolean;
  onSelectAsset: (asset: SelectedAssetInfo) => void;
  onOpenFeijaoImport?: () => void;
}

const TABS: readonly { id: AssetCategory; label: string }[] = [
  { id: "acoes", label: "Ações" },
  { id: "commodities", label: "Commodities" },
  { id: "moedas", label: "Moedas" },
  { id: "indices", label: "Índices" },
];

const AUTO_ROTATE_SECONDS = 40;

interface RotationStep {
  tab: AssetCategory;
  subTab?: CommoditySubTab;
}

const ROTATION_SEQUENCE: readonly RotationStep[] = [
  { tab: "acoes" },
  { tab: "commodities", subTab: "brasil" },
  { tab: "commodities", subTab: "internacional" },
  { tab: "moedas" },
  { tab: "indices" },
];

export function WatchlistTable({
  quotes,
  commodities,
  cepea,
  fxRates,
  indices,
  usdBrlRate,
  selectedSymbol,
  isLoading,
  tvModeEnabled = true,
  onSelectAsset,
  onOpenFeijaoImport,
}: WatchlistTableProps) {
  const [activeTab, setActiveTab] = useState<AssetCategory>("acoes");
  const [commoditySubTab, setCommoditySubTab] =
    useState<CommoditySubTab>("brasil");
  const [autoRotate, setAutoRotate] = useState<boolean>(tvModeEnabled);
  const [countdown, setCountdown] = useState<number>(AUTO_ROTATE_SECONDS);
  const [search, setSearch] = useState<string>("");
  const [sortField, setSortField] = useState<SortField>("volume");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");

  useEffect(() => {
    setAutoRotate(tvModeEnabled);
    setCountdown(AUTO_ROTATE_SECONDS);
  }, [tvModeEnabled]);

  useEffect(() => {
    if (!autoRotate || search.trim().length > 0) return;

    const timerId = window.setInterval(() => {
      if (document.hidden) return;
      setCountdown((prev) => {
        if (prev > 1) return prev - 1;

        const currentIndex = ROTATION_SEQUENCE.findIndex(
          (step) =>
            step.tab === activeTab &&
            (step.tab !== "commodities" || step.subTab === commoditySubTab)
        );
        const nextStep =
          ROTATION_SEQUENCE[(currentIndex + 1) % ROTATION_SEQUENCE.length] ??
          ROTATION_SEQUENCE[0]!;

        setActiveTab(nextStep.tab);
        if (nextStep.subTab) {
          setCommoditySubTab(nextStep.subTab);
        }
        return AUTO_ROTATE_SECONDS;
      });
    }, 1000);

    return () => window.clearInterval(timerId);
  }, [autoRotate, activeTab, commoditySubTab, search]);

  const handleSelectTab = (tab: AssetCategory): void => {
    setActiveTab(tab);
    setCountdown(AUTO_ROTATE_SECONDS);
  };

  const handleSelectCommoditySubTab = (subTab: CommoditySubTab): void => {
    setCommoditySubTab(subTab);
    setCountdown(AUTO_ROTATE_SECONDS);
  };

  const hasAnyVolume = useMemo(
    () => quotes.some((q) => q.volume > 0),
    [quotes]
  );
  const volumeIsAvgOnly = useMemo(
    () =>
      quotes.length > 0 &&
      quotes.every((q) => q.volume === 0 || q.volumeIsAverage),
    [quotes]
  );

  const handleSort = (field: SortField): void => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDirection(field === "symbol" ? "asc" : "desc");
    }
  };

  const filteredStocks = useMemo(() => {
    const term = search.trim().toUpperCase();
    const filtered = term
      ? quotes.filter(
          (q) =>
            q.symbol.toUpperCase().includes(term) ||
            q.shortName.toUpperCase().includes(term)
        )
      : quotes;

    return [...filtered].sort((a, b) => {
      const dir = sortDirection === "asc" ? 1 : -1;
      if (sortField === "symbol") {
        return a.symbol.localeCompare(b.symbol) * dir;
      }
      const valA = a[sortField] ?? -Infinity;
      const valB = b[sortField] ?? -Infinity;
      return (valA - valB) * dir;
    });
  }, [quotes, search, sortField, sortDirection]);

  const filteredCommodities = useMemo(() => {
    const term = search.trim().toUpperCase();
    if (!term) return commodities;
    return commodities.filter(
      (c) =>
        c.displayCode.toUpperCase().includes(term) ||
        c.name.toUpperCase().includes(term) ||
        c.exchange.toUpperCase().includes(term)
    );
  }, [commodities, search]);

  const filteredCepea = useMemo(() => {
    const term = search.trim().toUpperCase();
    if (!term) return cepea;
    return cepea.filter(
      (c) =>
        c.name.toUpperCase().includes(term) ||
        c.unit.toUpperCase().includes(term)
    );
  }, [cepea, search]);

  const filteredFx = useMemo(() => {
    const term = search.trim().toUpperCase();
    if (!term) return fxRates;
    return fxRates.filter(
      (r) =>
        r.code.toUpperCase().includes(term) ||
        r.name.toUpperCase().includes(term)
    );
  }, [fxRates, search]);

  const filteredIndices = useMemo(() => {
    const term = search.trim().toUpperCase();
    if (!term) return indices;
    return indices.filter(
      (i) =>
        i.label.toUpperCase().includes(term) ||
        (i.name ?? "").toUpperCase().includes(term) ||
        (i.region ?? "").toUpperCase().includes(term)
    );
  }, [indices, search]);

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) {
      return <ArrowUpDown className="h-3 w-3 opacity-35" />;
    }
    return sortDirection === "asc" ? (
      <ArrowUp className="h-3 w-3 text-amber-400" />
    ) : (
      <ArrowDown className="h-3 w-3 text-amber-400" />
    );
  };

  return (
    <section className="flex flex-col border border-zinc-800 bg-zinc-950 rounded-sm overflow-hidden h-full">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-zinc-800 bg-zinc-900/60 shrink-0">
        <div className="flex items-center gap-3 flex-wrap">
          <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-200">
            Monitor de Mercado
          </h2>
          <div className="inline-flex rounded-xs border border-zinc-800 bg-zinc-950 p-0.5 text-xs">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectTab(tab.id)}
                className={`px-2.5 py-0.5 rounded-xs text-[11px] font-medium transition-colors cursor-pointer ${
                  activeTab === tab.id
                    ? "bg-amber-500 text-zinc-950 font-semibold"
                    : "text-zinc-400 hover:text-zinc-100"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              setAutoRotate((prev) => !prev);
              setCountdown(AUTO_ROTATE_SECONDS);
            }}
            title={
              autoRotate
                ? "Modo TV ativo: alterna abas automaticamente a cada 40s (clique para pausar)"
                : "Modo TV pausado (clique para ativar rotação automática de 40s)"
            }
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-xs border font-mono text-[10.5px] transition-colors cursor-pointer ${
              autoRotate
                ? "border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20"
                : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
            }`}
          >
            {autoRotate ? (
              <Pause className="h-2.5 w-2.5" />
            ) : (
              <Play className="h-2.5 w-2.5" />
            )}
            <span>{autoRotate ? `TV ${countdown}s` : "TV off"}</span>
          </button>
        </div>

        <div className="relative w-44 sm:w-52">
          <Search className="h-3.5 w-3.5 text-zinc-500 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar ativo..."
            aria-label="Filtrar ativo"
            className="w-full bg-zinc-950 border border-zinc-800 rounded-sm pl-7 pr-2 py-1 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-amber-500/60"
          />
        </div>
      </div>

      <div className="overflow-auto flex-1">
        {activeTab === "acoes" && (
          <table className="w-full border-collapse text-xs tabular-nums">
            <thead className="sticky top-0 z-10 bg-zinc-900 text-zinc-400 border-b border-zinc-800">
              <tr>
                <th scope="col" className="px-2.5 py-1.5 text-left font-semibold">
                  <button
                    type="button"
                    onClick={() => handleSort("symbol")}
                    className="inline-flex items-center gap-1 hover:text-zinc-100 cursor-pointer"
                  >
                    <span>Ativo</span>
                    {renderSortIcon("symbol")}
                  </button>
                </th>
                <th scope="col" className="px-2.5 py-1.5 text-right font-semibold">
                  <button
                    type="button"
                    onClick={() => handleSort("price")}
                    className="inline-flex items-center gap-1 hover:text-zinc-100 cursor-pointer"
                  >
                    <span>Preço</span>
                    {renderSortIcon("price")}
                  </button>
                </th>
                <th
                  scope="col"
                  title="Variação no pregão atual"
                  className="px-2.5 py-1.5 text-right font-semibold"
                >
                  <button
                    type="button"
                    onClick={() => handleSort("changeDay")}
                    className="inline-flex items-center gap-1 hover:text-zinc-100 cursor-pointer"
                  >
                    <span>Dia</span>
                    {renderSortIcon("changeDay")}
                  </button>
                </th>
                <th
                  scope="col"
                  title="Variação nos últimos 7 dias corridos"
                  className="px-2.5 py-1.5 text-right font-semibold hidden md:table-cell"
                >
                  <button
                    type="button"
                    onClick={() => handleSort("changeWeek")}
                    className="inline-flex items-center gap-1 hover:text-zinc-100 cursor-pointer"
                  >
                    <span>7d</span>
                    {renderSortIcon("changeWeek")}
                  </button>
                </th>
                <th
                  scope="col"
                  title="Variação nos últimos 30 dias corridos"
                  className="px-2.5 py-1.5 text-right font-semibold hidden md:table-cell"
                >
                  <button
                    type="button"
                    onClick={() => handleSort("changeMonth")}
                    className="inline-flex items-center gap-1 hover:text-zinc-100 cursor-pointer"
                  >
                    <span>30d</span>
                    {renderSortIcon("changeMonth")}
                  </button>
                </th>
                <th
                  scope="col"
                  title="Variação nos últimos 12 meses corridos"
                  className="px-2.5 py-1.5 text-right font-semibold hidden md:table-cell"
                >
                  <button
                    type="button"
                    onClick={() => handleSort("changeYear")}
                    className="inline-flex items-center gap-1 hover:text-zinc-100 cursor-pointer"
                  >
                    <span>12m</span>
                    {renderSortIcon("changeYear")}
                  </button>
                </th>
                {hasAnyVolume && (
                  <th
                    scope="col"
                    title={
                      volumeIsAvgOnly
                        ? "Volume médio diário (10 dias) — mercado fora do pregão"
                        : "Volume negociado na sessão"
                    }
                    className="px-2.5 py-1.5 text-right font-semibold"
                  >
                    <button
                      type="button"
                      onClick={() => handleSort("volume")}
                      className="inline-flex items-center gap-1 hover:text-zinc-100 cursor-pointer"
                    >
                      <span>{volumeIsAvgOnly ? "Vol. Méd." : "Volume"}</span>
                      {renderSortIcon("volume")}
                    </button>
                  </th>
                )}
              </tr>
            </thead>

            <tbody className="divide-y divide-zinc-900">
              {isLoading && quotes.length === 0 ? (
                <tr>
                  <td
                    colSpan={hasAnyVolume ? 7 : 6}
                    className="px-3 py-8 text-center text-zinc-500"
                  >
                    Carregando ações da B3...
                  </td>
                </tr>
              ) : filteredStocks.length === 0 ? (
                <tr>
                  <td
                    colSpan={hasAnyVolume ? 7 : 6}
                    className="px-3 py-8 text-center text-zinc-500"
                  >
                    {isLoading
                      ? "Carregando ações da B3..."
                      : quotes.length === 0
                        ? "Sem cotações disponíveis no momento."
                        : "Nenhuma ação encontrada."}
                  </td>
                </tr>
              ) : (
                filteredStocks.map((item) => {
                  const isSelected = item.symbol === selectedSymbol;
                  return (
                    <tr
                      key={item.symbol}
                      onClick={() =>
                        onSelectAsset({
                          symbol: item.symbol,
                          title: item.symbol,
                          subtitle: item.shortName,
                          precision: 2,
                          currencyPrefix: "R$ ",
                        })
                      }
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? "bg-amber-500/10 hover:bg-amber-500/15"
                          : "hover:bg-zinc-900/80"
                      }`}
                    >
                      <td className="px-2.5 py-1.5">
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-1 h-4 rounded-xs ${
                              isSelected ? "bg-amber-400" : "bg-transparent"
                            }`}
                          />
                          <div>
                            <div className="flex items-center gap-1 font-mono font-bold text-zinc-100 leading-tight">
                              <StatusDot status={item.status} updatedAt={item.updatedAt} />
                              <span>{item.symbol}</span>
                            </div>
                            <div className="text-[10.5px] text-zinc-500 truncate max-w-[140px] leading-tight">
                              {item.shortName}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono font-semibold text-zinc-100">
                        {formatBRL(item.price)}
                      </td>
                      <td
                        className={`px-2.5 py-1.5 text-right font-mono font-semibold ${getChangeColorClass(
                          item.changeDay
                        )}`}
                      >
                        {formatPercent(item.changeDay)}
                      </td>
                      <td
                        className={`px-2.5 py-1.5 text-right font-mono hidden md:table-cell ${getChangeColorClass(
                          item.changeWeek
                        )}`}
                      >
                        {formatPercent(item.changeWeek)}
                      </td>
                      <td
                        className={`px-2.5 py-1.5 text-right font-mono hidden md:table-cell ${getChangeColorClass(
                          item.changeMonth
                        )}`}
                      >
                        {formatPercent(item.changeMonth)}
                      </td>
                      <td
                        className={`px-2.5 py-1.5 text-right font-mono hidden md:table-cell ${getChangeColorClass(
                          item.changeYear
                        )}`}
                      >
                        {formatPercent(item.changeYear)}
                      </td>
                      {hasAnyVolume && (
                        <td className="px-2.5 py-1.5 text-right font-mono text-zinc-400">
                          {formatVolume(item.volume)}
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        )}

        {activeTab === "commodities" && (
          <div className="flex flex-col h-full">
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-zinc-900/40 border-b border-zinc-800/80 text-xs shrink-0">
              <div className="inline-flex rounded-xs border border-zinc-800 bg-zinc-950 p-0.5">
                <button
                  type="button"
                  onClick={() => handleSelectCommoditySubTab("brasil")}
                  className={`px-2 py-0.5 rounded-xs text-[11px] font-medium transition-colors cursor-pointer ${
                    commoditySubTab === "brasil"
                      ? "bg-zinc-800 text-amber-300 font-semibold"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  Mercado Brasileiro (CEPEA)
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectCommoditySubTab("internacional")}
                  className={`px-2 py-0.5 rounded-xs text-[11px] font-medium transition-colors cursor-pointer ${
                    commoditySubTab === "internacional"
                      ? "bg-zinc-800 text-amber-300 font-semibold"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  Internacional (CME / ICE)
                </button>
              </div>
              <div className="flex items-center gap-2">
                {commoditySubTab === "brasil" && onOpenFeijaoImport && (
                  <button
                    type="button"
                    onClick={onOpenFeijaoImport}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-xs border border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 text-[10.5px] font-medium cursor-pointer transition-colors"
                  >
                    <Upload className="h-3 w-3" />
                    Importar print Feijão
                  </button>
                )}
                <span className="text-[10.5px] text-zinc-500">
                  {commoditySubTab === "brasil"
                    ? "Fonte: CEPEA/ESALQ-USP · Indicadores diários físicos"
                    : "Bolsas internacionais (~15 min atraso) · Clique para impacto USD × BRL"}
                </span>
              </div>
            </div>

            {commoditySubTab === "brasil" ? (
              <table className="w-full border-collapse text-xs tabular-nums">
                <thead className="sticky top-0 z-10 bg-zinc-900 text-zinc-400 border-b border-zinc-800">
                  <tr>
                    <th scope="col" className="px-2.5 py-1.5 text-left font-semibold">
                      Indicador CEPEA
                    </th>
                    <th scope="col" className="px-2.5 py-1.5 text-left font-semibold hidden sm:table-cell">
                      Unidade
                    </th>
                    <th scope="col" className="px-2.5 py-1.5 text-right font-semibold">
                      Valor (R$)
                    </th>
                    <th
                      scope="col"
                      title="Equivalente em dólares pela cotação comercial atual"
                      className="px-2.5 py-1.5 text-right font-semibold hidden md:table-cell"
                    >
                      Equiv. US$
                    </th>
                    <th scope="col" className="px-2.5 py-1.5 text-right font-semibold">
                      Ref.
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-900">
                  {filteredCepea.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-8 text-center text-zinc-500">
                        {isLoading
                          ? "Carregando indicadores CEPEA/ESALQ-USP..."
                          : "Nenhum indicador CEPEA encontrado."}
                      </td>
                    </tr>
                  ) : (
                    filteredCepea.map((item) => {
                      const cepeaSymbol = `CEPEA:${item.id}`;
                      const isSelected = selectedSymbol === cepeaSymbol;
                      const equivUsd =
                        usdBrlRate !== null && usdBrlRate > 0
                          ? item.valueBrl / usdBrlRate
                          : null;

                      return (
                        <tr
                          key={item.id}
                          onClick={() => {
                            onSelectAsset({
                              symbol: cepeaSymbol,
                              title: item.name,
                              subtitle: `CEPEA/Esalq · ${item.unit}`,
                              precision: item.value < 10 ? 4 : 2,
                              currencyPrefix: "R$ ",
                              isUsdCommodity: false,
                              cepeaIndicator: item,
                            });
                          }}
                          className={`cursor-pointer transition-colors ${
                            isSelected
                              ? "bg-amber-500/10 hover:bg-amber-500/15"
                              : "hover:bg-zinc-900/80"
                          }`}
                        >
                          <td className="px-2.5 py-2">
                            <div className="flex items-center gap-2">
                              <span
                                className={`w-1 h-4 rounded-xs ${
                                  isSelected ? "bg-amber-400" : "bg-transparent"
                                }`}
                              />
                              <div>
                                <div className="font-semibold text-zinc-100 leading-tight">
                                  {item.name}
                                </div>
                                <div className="text-[10.5px] text-zinc-500 sm:hidden leading-tight">
                                  {item.unit}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-2.5 py-2 text-zinc-400 hidden sm:table-cell">
                            {item.unit}
                          </td>
                          <td className="px-2.5 py-2 text-right font-mono font-semibold text-zinc-100">
                            {item.currencySymbol}{" "}
                            {item.value.toLocaleString("pt-BR", {
                              minimumFractionDigits: item.value < 10 ? 4 : 2,
                              maximumFractionDigits: item.value < 10 ? 4 : 2,
                            })}
                          </td>
                          <td className="px-2.5 py-2 text-right font-mono text-zinc-300 hidden md:table-cell">
                            {equivUsd !== null ? formatUSD(equivUsd) : "—"}
                          </td>
                          <td className="px-2.5 py-2 text-right font-mono text-zinc-400">
                            {item.date}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            ) : (
              <table className="w-full border-collapse text-xs tabular-nums">
                <thead className="sticky top-0 z-10 bg-zinc-900 text-zinc-400 border-b border-zinc-800">
                  <tr>
                    <th scope="col" className="px-2.5 py-1.5 text-left font-semibold">
                      Commodity
                    </th>
                    <th scope="col" className="px-2.5 py-1.5 text-right font-semibold">
                      Cotação Intl.
                    </th>
                    <th
                      scope="col"
                      title="Referência internacional convertida para unidade comercial brasileira pelo dólar atual (não representa preço físico CEPEA)"
                      className="px-2.5 py-1.5 text-right font-semibold hidden sm:table-cell"
                    >
                      Ref. R$ (BR)
                    </th>
                    <th scope="col" className="px-2.5 py-1.5 text-right font-semibold">
                      Dia
                    </th>
                    <th scope="col" className="px-2.5 py-1.5 text-right font-semibold hidden md:table-cell">
                      7d
                    </th>
                    <th scope="col" className="px-2.5 py-1.5 text-right font-semibold hidden md:table-cell">
                      30d
                    </th>
                    <th scope="col" className="px-2.5 py-1.5 text-right font-semibold hidden lg:table-cell">
                      12m
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-900">
                  {filteredCommodities.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-3 py-8 text-center text-zinc-500">
                        {isLoading
                          ? "Carregando commodities internacionais..."
                          : "Nenhuma commodity encontrada."}
                      </td>
                    </tr>
                  ) : (
                    filteredCommodities.map((item) => {
                      const isSelected = item.symbol === selectedSymbol;
                      const brRef =
                        usdBrlRate !== null && usdBrlRate > 0
                          ? convertUsdToBrUnit(
                              item.symbol,
                              item.priceUsd,
                              usdBrlRate
                            )
                          : null;

                      return (
                        <tr
                          key={item.symbol}
                          onClick={() =>
                            onSelectAsset({
                              symbol: item.symbol,
                              title: item.displayCode,
                              subtitle: `${item.name} · ${item.exchange} (${item.unit})`,
                              precision: 2,
                              currencyPrefix:
                                item.currency === "USc" ? "US¢ " : "US$ ",
                              isUsdCommodity: true,
                            })
                          }
                          className={`cursor-pointer transition-colors ${
                            isSelected
                              ? "bg-amber-500/10 hover:bg-amber-500/15"
                              : "hover:bg-zinc-900/80"
                          }`}
                        >
                          <td className="px-2.5 py-1.5">
                            <div className="flex items-center gap-2">
                              <span
                                className={`w-1 h-4 rounded-xs ${
                                  isSelected ? "bg-amber-400" : "bg-transparent"
                                }`}
                              />
                              <div>
                                <div className="flex items-center gap-1.5">
                                  <span className="flex items-center gap-1 font-mono font-bold text-zinc-100 leading-tight">
                                    <StatusDot status={item.status} updatedAt={item.updatedAt} />
                                    <span>{item.displayCode}</span>
                                  </span>
                                  <span className="text-[10px] px-1 rounded bg-zinc-800 text-zinc-400 font-mono">
                                    {item.exchange}
                                  </span>
                                </div>
                                <div className="text-[10.5px] text-zinc-500 leading-tight">
                                  {item.name} · {item.unit}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-mono font-semibold text-zinc-100">
                            {item.currency === "USc"
                              ? formatUSc(item.price)
                              : formatUSD(item.price)}
                          </td>
                          <td
                            title={
                              brRef
                                ? `${brRef.conversionNote} · Referência internacional convertida (não é preço físico CEPEA)`
                                : undefined
                            }
                            className="px-2.5 py-1.5 text-right font-mono text-zinc-200 hidden sm:table-cell"
                          >
                            {brRef !== null ? (
                              <div className="leading-tight">
                                <div>{formatBRL(brRef.valueBrl)}</div>
                                <div className="text-[9.5px] text-zinc-500 font-sans">
                                  {brRef.brUnit}
                                </div>
                              </div>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td
                            className={`px-2.5 py-1.5 text-right font-mono font-semibold ${getChangeColorClass(
                              item.changeDay
                            )}`}
                          >
                            {formatPercent(item.changeDay)}
                          </td>
                          <td
                            className={`px-2.5 py-1.5 text-right font-mono hidden md:table-cell ${getChangeColorClass(
                              item.changeWeek
                            )}`}
                          >
                            {formatPercent(item.changeWeek)}
                          </td>
                          <td
                            className={`px-2.5 py-1.5 text-right font-mono hidden md:table-cell ${getChangeColorClass(
                              item.changeMonth
                            )}`}
                          >
                            {formatPercent(item.changeMonth)}
                          </td>
                          <td
                            className={`px-2.5 py-1.5 text-right font-mono hidden lg:table-cell ${getChangeColorClass(
                              item.changeYear
                            )}`}
                          >
                            {formatPercent(item.changeYear)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            )}
          </div>
        )}

        {activeTab === "moedas" && (
          <table className="w-full border-collapse text-xs tabular-nums">
            <thead className="sticky top-0 z-10 bg-zinc-900 text-zinc-400 border-b border-zinc-800">
              <tr>
                <th scope="col" className="px-2.5 py-1.5 text-left font-semibold">
                  Par de Moedas
                </th>
                <th scope="col" className="px-2.5 py-1.5 text-right font-semibold">
                  Compra
                </th>
                <th scope="col" className="px-2.5 py-1.5 text-right font-semibold hidden sm:table-cell">
                  Venda
                </th>
                <th scope="col" className="px-2.5 py-1.5 text-right font-semibold">
                  Dia
                </th>
                <th scope="col" className="px-2.5 py-1.5 text-right font-semibold hidden md:table-cell">
                  Mín / Máx Dia
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-900">
              {filteredFx.map((rate) => {
                const yahooSym =
                  rate.code === "USD-BRL"
                    ? "BRL=X"
                    : `${rate.code.replace("-", "")}=X`;
                const isSelected = yahooSym === selectedSymbol;
                return (
                  <tr
                    key={rate.code}
                    onClick={() =>
                      onSelectAsset({
                        symbol: yahooSym,
                        title: rate.code.replace("-", "/"),
                        subtitle: rate.name,
                        precision: 4,
                        currencyPrefix: "R$ ",
                      })
                    }
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-amber-500/10 hover:bg-amber-500/15"
                        : "hover:bg-zinc-900/80"
                    }`}
                  >
                    <td className="px-2.5 py-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-1 h-4 rounded-xs ${
                            isSelected ? "bg-amber-400" : "bg-transparent"
                          }`}
                        />
                        <div>
                          <div className="flex items-center gap-1 font-mono font-bold text-zinc-100 leading-tight">
                            <StatusDot status={rate.status} updatedAt={rate.timestamp} />
                            <span>{rate.code.replace("-", "/")}</span>
                          </div>
                          <div className="text-[10.5px] text-zinc-500 leading-tight">
                            {rate.name}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono font-semibold text-zinc-100">
                      R$ {formatFx(rate.bid)}
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono text-zinc-300 hidden sm:table-cell">
                      R$ {formatFx(rate.ask)}
                    </td>
                    <td
                      className={`px-2.5 py-2 text-right font-mono font-semibold ${getChangeColorClass(
                        rate.changePercent
                      )}`}
                    >
                      {formatPercent(rate.changePercent)}
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono text-zinc-400 hidden md:table-cell">
                      {formatFx(rate.low)} – {formatFx(rate.high)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {activeTab === "indices" && (
          <table className="w-full border-collapse text-xs tabular-nums">
            <thead className="sticky top-0 z-10 bg-zinc-900 text-zinc-400 border-b border-zinc-800">
              <tr>
                <th scope="col" className="px-2.5 py-1.5 text-left font-semibold">
                  Índice
                </th>
                <th scope="col" className="px-2.5 py-1.5 text-left font-semibold hidden sm:table-cell">
                  Região
                </th>
                <th scope="col" className="px-2.5 py-1.5 text-right font-semibold">
                  Pontos / Preço
                </th>
                <th scope="col" className="px-2.5 py-1.5 text-right font-semibold">
                  Dia
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-900">
              {filteredIndices.map((idx) => {
                const isSelected = idx.symbol === selectedSymbol;
                return (
                  <tr
                    key={idx.symbol}
                    onClick={() =>
                      onSelectAsset({
                        symbol: idx.symbol,
                        title: idx.label,
                        subtitle: idx.name ?? idx.label,
                        precision: idx.symbol === "BOVA11" ? 2 : 0,
                        currencyPrefix: idx.symbol === "BOVA11" ? "R$ " : "",
                      })
                    }
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-amber-500/10 hover:bg-amber-500/15"
                        : "hover:bg-zinc-900/80"
                    }`}
                  >
                    <td className="px-2.5 py-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-1 h-4 rounded-xs ${
                            isSelected ? "bg-amber-400" : "bg-transparent"
                          }`}
                        />
                        <div>
                          <div className="flex items-center gap-1 font-mono font-bold text-zinc-100 leading-tight">
                            <StatusDot status={idx.status} updatedAt={idx.updatedAt} />
                            <span>{idx.label}</span>
                          </div>
                          <div className="text-[10.5px] text-zinc-500 leading-tight">
                            {idx.name ?? idx.symbol}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-2.5 py-2 text-zinc-400 hidden sm:table-cell">
                      {idx.region ?? "Global"}
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono font-semibold text-zinc-100">
                      {idx.symbol === "BOVA11"
                        ? formatBRL(idx.price)
                        : formatPoints(idx.price)}
                    </td>
                    <td
                      className={`px-2.5 py-2 text-right font-mono font-semibold ${getChangeColorClass(
                        idx.changePercent
                      )}`}
                    >
                      {formatPercent(idx.changePercent)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}

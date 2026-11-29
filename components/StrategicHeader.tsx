"use client";

import { Presentation, RefreshCw, Tv } from "lucide-react";
import type { SourceMeta } from "@/hooks/useMarketData";
import {
  formatBRL,
  formatBrasiliaTime,
  formatFx,
  formatPercent,
  formatPoints,
  formatUSD,
  getChangeColorClass,
} from "@/lib/format";
import type {
  CepeaIndicator,
  CommodityQuote,
  DataStatus,
  FxRate,
  IndexQuote,
  MarketStatus,
  SelectedAssetInfo,
} from "@/lib/types";
import { StatusDot } from "./StatusDot";

interface StrategicHeaderProps {
  fxRates: FxRate[];
  indices: IndexQuote[];
  commodities: CommodityQuote[];
  cepea: CepeaIndicator[];
  fxMeta?: SourceMeta | null;
  quotesMeta?: SourceMeta | null;
  commoditiesMeta?: SourceMeta | null;
  marketStatus: MarketStatus;
  latestQuoteAt: string | null;
  secondsAgo: number;
  isRefreshing: boolean;
  tvModeEnabled: boolean;
  onToggleTvMode: () => void;
  demoActive: boolean;
  onToggleDemo: () => void;
  onRefresh: () => void;
  onSelectAsset: (asset: SelectedAssetInfo) => void;
}

export function StrategicHeader({
  fxRates,
  indices,
  commodities,
  cepea,
  fxMeta,
  quotesMeta,
  commoditiesMeta,
  marketStatus,
  latestQuoteAt,
  secondsAgo,
  isRefreshing,
  tvModeEnabled,
  onToggleTvMode,
  demoActive,
  onToggleDemo,
  onRefresh,
  onSelectAsset,
}: StrategicHeaderProps) {
  const usd = fxRates.find((r) => r.code === "USD-BRL");
  const ibov = indices.find((i) => i.symbol === "^BVSP");
  const sp500 = indices.find((i) => i.symbol === "^GSPC");
  const brent = commodities.find((c) => c.symbol === "BZ=F");
  const milhoCepea = cepea.find((c) => c.id === 77);
  const ouro = commodities.find((c) => c.symbol === "GC=F");

  const quoteTimeLabel = formatBrasiliaTime(latestQuoteAt);

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-800 bg-zinc-950/95 backdrop-blur px-3 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-zinc-900">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center px-2 py-0.5 rounded-xs bg-amber-500 text-zinc-950 font-black tracking-wider text-xs leading-none">
              DYNAMICS TRADE
            </span>
            <span className="hidden sm:inline text-[10px] font-semibold tracking-[0.22em] text-zinc-400 uppercase">
              Market Intelligence
            </span>
          </div>
          <span className="hidden xl:inline text-[11px] text-zinc-500 border-l border-zinc-800 pl-3">
            Mercados · Commodities · Câmbio · Inteligência econômica
          </span>
        </div>

        <div className="flex items-center gap-2 text-xs shrink-0">
          <span
            title={marketStatus.detail}
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border font-medium text-[11px] ${
              marketStatus.isOpen
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                : "border-zinc-700 bg-zinc-900 text-zinc-400"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                marketStatus.isOpen
                  ? "bg-emerald-400 animate-pulse"
                  : "bg-zinc-500"
              }`}
            />
            {marketStatus.label}
          </span>

          <span
            title="Horário da última cotação recebida na fonte / tempo desde a última sincronização do painel"
            className="text-zinc-400 text-[11px] hidden md:inline font-mono"
          >
            Cotação <strong className="text-zinc-200">{quoteTimeLabel}</strong>
            <span className="text-zinc-600 mx-1">·</span>
            Sync há <strong className="text-zinc-200">{secondsAgo}s</strong>
          </span>

          <button
            type="button"
            onClick={onToggleDemo}
            title={
              demoActive
                ? "Encerrar apresentação guiada"
                : "Iniciar apresentação guiada das funcionalidades"
            }
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border transition-colors cursor-pointer text-[11px] font-medium ${
              demoActive
                ? "border-amber-400 bg-amber-500 text-zinc-950 font-semibold"
                : "border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-amber-500/40 hover:text-amber-300"
            }`}
          >
            <Presentation className="h-3 w-3" />
            <span className="hidden sm:inline">Demo</span>
          </button>

          <button
            type="button"
            onClick={onToggleTvMode}
            title={
              tvModeEnabled
                ? "Pausar Modo TV global (Radar e Monitor de Mercado)"
                : "Ativar Modo TV global (Radar e Monitor de Mercado)"
            }
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border transition-colors cursor-pointer text-[11px] font-medium ${
              tvModeEnabled
                ? "border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20"
                : "border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Tv className="h-3 w-3" />
            <span className="hidden sm:inline">
              {tvModeEnabled ? "TV ON" : "TV OFF"}
            </span>
          </button>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            title="Atualizar dados agora"
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 hover:text-white disabled:opacity-50 transition-colors cursor-pointer text-[11px] font-medium"
          >
            <RefreshCw
              className={`h-3 w-3 ${isRefreshing ? "animate-spin" : ""}`}
            />
            <span className="hidden sm:inline">Atualizar</span>
          </button>
        </div>
      </div>

      {/* Faixa de 6 indicadores estratégicos */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5 pt-2">
        <StrategicCard
          label="DÓLAR COMERCIAL"
          value={usd ? `R$ ${formatFx(usd.bid)}` : "—"}
          change={usd?.changePercent ?? null}
          status={usd?.status ?? "unavailable"}
          updatedAt={usd?.timestamp}
          source={fxMeta?.sourceLabel ?? "AwesomeAPI"}
          fromCache={fxMeta?.fromCache}
          onClick={() =>
            onSelectAsset({
              symbol: "BRL=X",
              title: "USD/BRL",
              subtitle: "Dólar Comercial",
              precision: 4,
              currencyPrefix: "R$ ",
            })
          }
        />
        <StrategicCard
          label="IBOVESPA"
          value={ibov ? formatPoints(ibov.price) : "—"}
          change={ibov?.changePercent ?? null}
          status={ibov?.status ?? "unavailable"}
          updatedAt={ibov?.updatedAt}
          source={quotesMeta?.sourceLabel ?? "Yahoo Finance"}
          fromCache={quotesMeta?.fromCache}
          onClick={() =>
            onSelectAsset({
              symbol: "^BVSP",
              title: "IBOV",
              subtitle: "Índice Ibovespa (B3)",
              precision: 0,
              currencyPrefix: "",
            })
          }
        />
        <StrategicCard
          label="S&P 500"
          value={sp500 ? formatPoints(sp500.price) : "—"}
          change={sp500?.changePercent ?? null}
          status={sp500?.status ?? "unavailable"}
          updatedAt={sp500?.updatedAt}
          source={quotesMeta?.sourceLabel ?? "Yahoo Finance"}
          fromCache={quotesMeta?.fromCache}
          onClick={() =>
            onSelectAsset({
              symbol: "^GSPC",
              title: "S&P 500",
              subtitle: "Índice S&P 500 (EUA)",
              precision: 2,
              currencyPrefix: "",
            })
          }
        />
        <StrategicCard
          label="PETRÓLEO BRENT"
          value={brent ? formatUSD(brent.priceUsd) : "—"}
          change={brent?.changeDay ?? null}
          status={brent?.status ?? "unavailable"}
          updatedAt={brent?.updatedAt}
          source={commoditiesMeta?.sourceLabel ?? "Yahoo Finance"}
          fromCache={commoditiesMeta?.fromCache}
          onClick={() =>
            onSelectAsset({
              symbol: "BZ=F",
              title: "BRENT",
              subtitle: "Petróleo Brent · ICE (barril)",
              precision: 2,
              currencyPrefix: "US$ ",
              isUsdCommodity: true,
            })
          }
        />
        <StrategicCard
          label="MILHO · CEPEA"
          value={milhoCepea ? formatBRL(milhoCepea.valueBrl) : "—"}
          change={null}
          status={milhoCepea ? "close" : "unavailable"}
          updatedAt={milhoCepea?.date}
          source="CEPEA/ESALQ (sc 60kg)"
          onClick={() => {
            if (!milhoCepea) return;
            onSelectAsset({
              symbol: "CEPEA:77",
              title: milhoCepea.name,
              subtitle: `CEPEA/Esalq · ${milhoCepea.unit}`,
              precision: 2,
              currencyPrefix: "R$ ",
              isUsdCommodity: false,
              cepeaIndicator: milhoCepea,
            });
          }}
        />
        <StrategicCard
          label="OURO · ONÇA"
          value={ouro ? formatUSD(ouro.priceUsd) : "—"}
          change={ouro?.changeDay ?? null}
          status={ouro?.status ?? "unavailable"}
          updatedAt={ouro?.updatedAt}
          source={commoditiesMeta?.sourceLabel ?? "Yahoo Finance"}
          fromCache={commoditiesMeta?.fromCache}
          onClick={() =>
            onSelectAsset({
              symbol: "GC=F",
              title: "OURO",
              subtitle: "Ouro · COMEX (onça troy)",
              precision: 2,
              currencyPrefix: "US$ ",
              isUsdCommodity: true,
            })
          }
        />
      </div>
    </header>
  );
}

interface StrategicCardProps {
  label: string;
  value: string;
  change: number | null;
  status: DataStatus;
  updatedAt?: string | null;
  source?: string;
  fromCache?: boolean;
  onClick: () => void;
}

function StrategicCard({
  label,
  value,
  change,
  status,
  updatedAt,
  source,
  fromCache,
  onClick,
}: StrategicCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col justify-between text-left px-2.5 py-1.5 rounded-sm border border-zinc-800/90 bg-zinc-900/40 hover:bg-zinc-900 hover:border-zinc-700 transition-colors cursor-pointer"
    >
      <div className="flex items-center justify-between gap-1.5">
        <span className="text-[10px] font-semibold tracking-wider text-zinc-400 uppercase truncate">
          {label}
        </span>
        <StatusDot
          status={status}
          updatedAt={updatedAt}
          source={source}
          fromCache={fromCache}
        />
      </div>
      <div className="flex items-baseline justify-between gap-2 mt-0.5">
        <span className="font-mono text-sm font-bold text-zinc-100 tabular-nums truncate">
          {value}
        </span>
        <span
          className={`font-mono text-[11px] font-semibold tabular-nums shrink-0 ${getChangeColorClass(
            change
          )}`}
        >
          {formatPercent(change)}
        </span>
      </div>
    </button>
  );
}

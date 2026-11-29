"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Newspaper,
  Pause,
  Play,
  Radar,
} from "lucide-react";
import type { SourceMeta } from "@/hooks/useMarketData";
import { formatBrasiliaTime } from "@/lib/format";
import { buildRadarAnalysis } from "@/lib/radar";
import type {
  CalendarResponse,
  CommodityQuote,
  DataStatus,
  EconomicEvent,
  FxRate,
  IndexQuote,
  MacroIndicator,
  MacroResponse,
  NewsItem,
  NewsResponse,
  NewsTopic,
  SelectedAssetInfo,
  StockQuote,
} from "@/lib/types";
import { StatusDot } from "./StatusDot";

export type RadarTab = "panorama" | "agenda" | "noticias";

const RADAR_TABS: readonly RadarTab[] = ["panorama", "agenda", "noticias"];
/** Ritmo independente e dessincronizado do Monitor de Mercado (40s). */
const RADAR_TV_SECONDS = 28;

interface MarketRadarProps {
  fxRates: FxRate[];
  indices: IndexQuote[];
  commodities: CommodityQuote[];
  quotes: StockQuote[];
  fxMeta?: SourceMeta | null;
  quotesMeta?: SourceMeta | null;
  commoditiesMeta?: SourceMeta | null;
  lastUpdatedAt?: string | null;
  macro?: MacroResponse | null;
  calendar?: CalendarResponse | null;
  news?: NewsResponse | null;
  tvModeEnabled?: boolean;
  forcedTab?: RadarTab | null;
  onSelectAsset?: (asset: SelectedAssetInfo) => void;
}

function getBadgeStyle(status: DataStatus): string {
  switch (status) {
    case "unavailable":
      return "bg-rose-500/10 text-rose-300 border-rose-500/30";
    case "cache":
      return "bg-sky-500/10 text-sky-300 border-sky-500/30";
    case "close":
      return "bg-zinc-800/80 text-zinc-300 border-zinc-700";
    case "delayed":
    case "live":
    default:
      return "bg-amber-500/10 text-amber-300 border-amber-500/25";
  }
}

function getTopicBadgeStyle(topic: NewsTopic): string {
  switch (topic) {
    case "Câmbio":
      return "bg-emerald-500/10 text-emerald-300 border-emerald-500/30";
    case "Juros":
      return "bg-amber-500/10 text-amber-300 border-amber-500/30";
    case "Agro":
      return "bg-lime-500/10 text-lime-300 border-lime-500/30";
    case "Energia":
      return "bg-orange-500/10 text-orange-300 border-orange-500/30";
    case "Macro":
    default:
      return "bg-sky-500/10 text-sky-300 border-sky-500/30";
  }
}

function formatShortBrDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    weekday: "short",
  })
    .format(d)
    .replace(".", "");
}

function formatMacroValue(indicator: MacroIndicator): string {
  const formatted = indicator.value.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return indicator.unit === "BRL" ? `R$ ${formatted}` : `${formatted}%`;
}

export function MarketRadar({
  fxRates,
  indices,
  commodities,
  quotes,
  fxMeta,
  quotesMeta,
  commoditiesMeta,
  lastUpdatedAt,
  macro,
  calendar,
  news,
  tvModeEnabled = true,
  forcedTab = null,
  onSelectAsset,
}: MarketRadarProps) {
  const [collapsed, setCollapsed] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<RadarTab>("panorama");
  const [tvRotate, setTvRotate] = useState<boolean>(tvModeEnabled);
  const [countdown, setCountdown] = useState<number>(RADAR_TV_SECONDS);

  useEffect(() => {
    if (forcedTab) {
      setCollapsed(false);
      setActiveTab(forcedTab);
    }
  }, [forcedTab]);

  useEffect(() => {
    setTvRotate(tvModeEnabled);
    setCountdown(RADAR_TV_SECONDS);
  }, [tvModeEnabled]);

  useEffect(() => {
    if (!tvRotate || collapsed) return;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      setCountdown((prev) => {
        if (prev <= 1) {
          setActiveTab((curr) => {
            const idx = RADAR_TABS.indexOf(curr);
            return RADAR_TABS[(idx + 1) % RADAR_TABS.length] ?? "panorama";
          });
          return RADAR_TV_SECONDS;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [tvRotate, collapsed]);

  const handleManualTab = (tab: RadarTab): void => {
    setActiveTab(tab);
    setCountdown(RADAR_TV_SECONDS);
  };

  const analysis = useMemo(
    () =>
      buildRadarAnalysis({
        fxRates,
        indices,
        commodities,
        quotes,
        generatedAt: lastUpdatedAt ?? undefined,
        fxMeta,
        quotesMeta,
        commoditiesMeta,
      }),
    [
      fxRates,
      indices,
      commodities,
      quotes,
      lastUpdatedAt,
      fxMeta,
      quotesMeta,
      commoditiesMeta,
    ]
  );

  const quotesTime = analysis.quotesRefAt
    ? formatBrasiliaTime(analysis.quotesRefAt)
    : null;
  const generatedTime = lastUpdatedAt
    ? formatBrasiliaTime(lastUpdatedAt)
    : null;

  const macroItems = macro?.indicators ?? [];
  const events = calendar?.events ?? [];
  const newsItems = news?.items ?? [];

  return (
    <section className="border border-zinc-800 bg-zinc-950 rounded-sm overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-zinc-900/70 border-b border-zinc-800">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <h2 className="text-xs font-semibold tracking-wider uppercase text-zinc-100 shrink-0">
            Radar de Mercado
          </h2>

          <span
            title={analysis.badge.detail}
            className={`inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded border font-medium shrink-0 ${getBadgeStyle(
              analysis.badge.status
            )}`}
          >
            <StatusDot
              status={analysis.badge.status}
              updatedAt={analysis.quotesRefAt}
              delayNote={analysis.badge.detail}
            />
            {analysis.badge.label}
          </span>

          {/* 3 Abas de Inteligência Econômica */}
          <div className="inline-flex items-center rounded-xs border border-zinc-800 bg-zinc-950 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => handleManualTab("panorama")}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-xs font-medium transition-colors cursor-pointer ${
                activeTab === "panorama"
                  ? "bg-amber-500 text-zinc-950 font-semibold"
                  : "text-zinc-400 hover:text-zinc-100"
              }`}
            >
              <Radar className="h-3 w-3" />
              Panorama
            </button>
            <button
              type="button"
              onClick={() => handleManualTab("agenda")}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-xs font-medium transition-colors cursor-pointer ${
                activeTab === "agenda"
                  ? "bg-amber-500 text-zinc-950 font-semibold"
                  : "text-zinc-400 hover:text-zinc-100"
              }`}
            >
              <Calendar className="h-3 w-3" />
              Agenda econômica
            </button>
            <button
              type="button"
              onClick={() => handleManualTab("noticias")}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-xs font-medium transition-colors cursor-pointer ${
                activeTab === "noticias"
                  ? "bg-amber-500 text-zinc-950 font-semibold"
                  : "text-zinc-400 hover:text-zinc-100"
              }`}
            >
              <Newspaper className="h-3 w-3" />
              Notícias
            </button>
          </div>

          {(quotesTime || generatedTime) && (
            <span
              title="Horário efetivo das cotações utilizadas vs. horário em que esta síntese foi gerada"
              className="hidden xl:inline text-[11px] text-zinc-500 font-mono truncate"
            >
              {quotesTime && <>Cotações {quotesTime} BRT</>}
              {quotesTime && generatedTime && (
                <span className="text-zinc-700 mx-1">·</span>
              )}
              {generatedTime && <>Análise {generatedTime} BRT</>}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {macroItems.length > 0 && (
            <div
              title="Referências macroeconômicas (BCB) e expectativas de mercado (Boletim Focus)"
              className="hidden 2xl:flex items-center gap-2.5 pr-2 border-r border-zinc-800 text-[10.5px] font-mono"
            >
              {macroItems.map((m) => (
                <MacroChip
                  key={m.id}
                  indicator={m}
                  compact
                  onSelectAsset={onSelectAsset}
                />
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setTvRotate((prev) => !prev);
              setCountdown(RADAR_TV_SECONDS);
            }}
            title={
              tvRotate
                ? "Pausar rotação automática do Radar"
                : "Ativar rotação automática do Radar (28s)"
            }
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-xs border text-[10.5px] font-mono transition-colors cursor-pointer ${
              tvRotate
                ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
            }`}
          >
            {tvRotate ? (
              <Pause className="h-2.5 w-2.5" />
            ) : (
              <Play className="h-2.5 w-2.5" />
            )}
            <span>{tvRotate ? `TV ${countdown}s` : "TV off"}</span>
          </button>

          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-100 cursor-pointer"
          >
            <span>{collapsed ? "Expandir" : "Recolher"}</span>
            {collapsed ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronUp className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {!collapsed && activeTab === "panorama" && (
        <div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-zinc-800/80 text-xs">
            <RadarBlock title="Panorama do dia" body={analysis.panorama} />
            <RadarBlock title="Impacto cambial" body={analysis.fxImpact} />
            <RadarBlock title="Commodities" body={analysis.commoditiesText} />
            <RadarBlock title="Pontos de atenção" body={analysis.attention} />
          </div>

          {macroItems.length > 0 && (
            <div className="2xl:hidden flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-1 bg-zinc-900/40 border-t border-zinc-800/80 text-[10.5px] font-mono">
              <span className="text-zinc-500 uppercase tracking-wider font-sans text-[10px] font-semibold">
                Macro BCB · Focus (expectativas de mercado)
              </span>
              {macroItems.map((m) => (
                <MacroChip
                  key={m.id}
                  indicator={m}
                  onSelectAsset={onSelectAsset}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {!collapsed && activeTab === "agenda" && (
        <div className="px-3 py-2">
          {events.length === 0 ? (
            <p className="text-xs text-zinc-400 py-2">
              {calendar?.warning ??
                "Agenda econômica indisponível no momento."}
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2">
              {events.slice(0, 4).map((ev) => (
                <EventCard key={ev.id} event={ev} />
              ))}
            </div>
          )}
        </div>
      )}

      {!collapsed && activeTab === "noticias" && (
        <div className="px-3 py-2">
          {newsItems.length === 0 ? (
            <p className="text-xs text-zinc-400 py-2">
              {news?.warning ??
                "Feed de notícias econômicas indisponível no momento."}
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
              {newsItems.slice(0, 6).map((item) => (
                <NewsCard key={item.id} item={item} />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

interface RadarBlockProps {
  title: string;
  body: string;
}

function RadarBlock({ title, body }: RadarBlockProps) {
  return (
    <div className="px-3 py-2">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
        {title}
      </div>
      <p className="text-[11.5px] leading-relaxed text-zinc-200">{body}</p>
    </div>
  );
}

function EventCard({ event }: { event: EconomicEvent }) {
  const impactStyle =
    event.impact === "alto"
      ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
      : "bg-zinc-800 text-zinc-300 border-zinc-700";

  return (
    <a
      href={event.url ?? "#"}
      target="_blank"
      rel="noreferrer"
      className="flex flex-col justify-between gap-1 px-2.5 py-1.5 rounded-xs border border-zinc-800/90 bg-zinc-900/40 hover:bg-zinc-900 hover:border-zinc-700 transition-colors"
    >
      <div className="flex items-center justify-between gap-1.5 text-[10px] font-mono">
        <span className="text-zinc-300 font-semibold uppercase">
          {formatShortBrDate(event.dateIso)} · {event.timeLabel}
        </span>
        <span
          className={`px-1 py-0.2 rounded border text-[9.5px] uppercase font-sans font-semibold ${impactStyle}`}
        >
          {event.impact === "alto" ? "Alto impacto" : "Médio"}
        </span>
      </div>
      <div className="text-[11.5px] font-medium text-zinc-100 leading-snug line-clamp-2">
        {event.title}
      </div>
      <div className="flex items-center justify-between text-[10px] text-zinc-500">
        <span>
          {event.country === "BR" ? "Brasil" : "EUA"} · {event.institution}
        </span>
        <span className="inline-flex items-center gap-0.5 text-zinc-500">
          {event.sourceType === "api"
            ? "API oficial"
            : event.sourceType === "confirmed"
              ? "Data confirmada"
              : "Recorrência semanal"}
          <ExternalLink className="h-2.5 w-2.5" />
        </span>
      </div>
    </a>
  );
}

function NewsCard({ item }: { item: NewsItem }) {
  return (
    <a
      href={item.url}
      target="_blank"
      rel="noreferrer"
      className="flex flex-col justify-between gap-1 px-2.5 py-1.5 rounded-xs border border-zinc-800/90 bg-zinc-900/40 hover:bg-zinc-900 hover:border-zinc-700 transition-colors"
    >
      <div className="flex items-center justify-between gap-1.5">
        <span
          className={`text-[9.5px] font-semibold uppercase px-1.5 py-0.2 rounded border ${getTopicBadgeStyle(
            item.topic
          )}`}
        >
          {item.topic}
        </span>
        <span className="text-[10px] text-zinc-500 font-mono truncate">
          {item.source} · {formatBrasiliaTime(item.publishedAt)}
        </span>
      </div>
      <div className="text-[11.5px] text-zinc-200 leading-snug line-clamp-2">
        {item.title}
      </div>
    </a>
  );
}

interface MacroChipProps {
  indicator: MacroIndicator;
  compact?: boolean;
  onSelectAsset?: (asset: SelectedAssetInfo) => void;
}

function MacroChip({ indicator, compact, onSelectAsset }: MacroChipProps) {
  const label = compact
    ? indicator.label.replace(/ \d{4}$/, "")
    : indicator.label;
  const isChartable = indicator.id === "selic" || indicator.id === "ipca12m";
  const tooltip = `${indicator.label} · ${indicator.source} · Ref.: ${indicator.reference}${
    isChartable ? " · Clique para ver o histórico no gráfico" : ""
  }`;

  if (isChartable && onSelectAsset) {
    const asset: SelectedAssetInfo =
      indicator.id === "selic"
        ? {
            symbol: "BCB:SELIC",
            title: "SELIC META (% a.a.)",
            subtitle: "Taxa Selic Meta · Banco Central do Brasil (SGS 432)",
            precision: 2,
            currencyPrefix: "",
          }
        : {
            symbol: "BCB:IPCA12M",
            title: "IPCA 12M (%)",
            subtitle: "Inflação acumulada em 12 meses · BCB/IBGE (SGS 13522)",
            precision: 2,
            currencyPrefix: "",
          };

    return (
      <button
        type="button"
        onClick={() => onSelectAsset(asset)}
        title={tooltip}
        className="text-zinc-400 hover:text-amber-300 transition-colors cursor-pointer underline-offset-2 hover:underline"
      >
        {label}:{" "}
        <strong className="text-zinc-200 hover:text-amber-300">
          {formatMacroValue(indicator)}
        </strong>
      </button>
    );
  }

  return (
    <span title={tooltip} className="text-zinc-400">
      {label}:{" "}
      <strong className="text-zinc-200">{formatMacroValue(indicator)}</strong>
    </span>
  );
}

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ColorType,
  CrosshairMode,
  LineStyle,
  createChart,
  type IChartApi,
  type ISeriesApi,
} from "lightweight-charts";
import type { CandlePoint } from "@/lib/types";

type ChartMode = "line" | "candles";

interface SmartChartProps {
  title: string;
  subtitle?: string;
  /** Etiqueta discreta para identificar claramente a origem da série histórica. */
  originBadge?: string;
  /** Faixa opcional compacta abaixo do cabeçalho (ex.: comparativo CEPEA físico vs. CBOT convertido). */
  subHeader?: React.ReactNode;
  candles: CandlePoint[];
  precision?: number;
  currencyPrefix?: string;
  className?: string;
  headerRight?: React.ReactNode;
  /** Barras sinalizadas como suspeitas pela checagem de integridade. Valores não são alterados. */
  anomalyCount?: number;
  historyWarning?: string;
}

export function SmartChart({
  title,
  subtitle,
  originBadge,
  subHeader,
  candles,
  precision = 2,
  currencyPrefix = "",
  className = "",
  headerRight,
  anomalyCount = 0,
  historyWarning,
}: SmartChartProps) {
  const [mode, setMode] = useState<ChartMode>("line");
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const mainSeriesRef = useRef<
    ISeriesApi<"Area"> | ISeriesApi<"Candlestick"> | null
  >(null);
  const avgSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);

  const stats = useMemo(() => {
    if (candles.length === 0) return null;
    let min = Infinity;
    let max = -Infinity;
    let sum = 0;

    for (const c of candles) {
      if (c.low < min) min = c.low;
      if (c.high > max) max = c.high;
      sum += c.close;
    }

    const avg = sum / candles.length;
    const latest = candles[candles.length - 1]?.close ?? avg;
    const diffPercent = avg > 0 ? ((latest - avg) / avg) * 100 : 0;

    return { min, max, avg, latest, diffPercent };
  }, [candles]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const chart = createChart(container, {
      width: container.clientWidth,
      height: Math.max(container.clientHeight, 100),
      layout: {
        background: { type: ColorType.Solid, color: "#09090b" },
        textColor: "#a1a1aa",
        fontFamily: "var(--font-mono), ui-monospace, monospace",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: "#18181b" },
        horzLines: { color: "#18181b" },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
      },
      rightPriceScale: {
        borderColor: "#27272a",
      },
      timeScale: {
        borderColor: "#27272a",
        timeVisible: false,
      },
    });

    const priceFormat = {
      type: "price" as const,
      precision,
      minMove: Number((1 / 10 ** precision).toFixed(precision)),
    };

    if (mode === "line") {
      const areaSeries = chart.addAreaSeries({
        lineColor: "#38bdf8",
        topColor: "rgba(56, 189, 248, 0.22)",
        bottomColor: "rgba(56, 189, 248, 0.01)",
        lineWidth: 2,
        priceFormat,
      });
      mainSeriesRef.current = areaSeries;
    } else {
      const candleSeries = chart.addCandlestickSeries({
        upColor: "#10b981",
        downColor: "#f43f5e",
        borderVisible: false,
        wickUpColor: "#10b981",
        wickDownColor: "#f43f5e",
        priceFormat,
      });
      mainSeriesRef.current = candleSeries;
    }

    const avgSeries = chart.addLineSeries({
      color: "#f59e0b",
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
      priceFormat,
    });

    chartRef.current = chart;
    avgSeriesRef.current = avgSeries;

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const nextWidth = Math.floor(entry.contentRect.width);
      const nextHeight = Math.floor(entry.contentRect.height);
      if (nextWidth > 0 && nextHeight > 0) {
        chart.applyOptions({
          width: nextWidth,
          height: nextHeight,
        });
      }
    });

    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      chart.remove();
      chartRef.current = null;
      mainSeriesRef.current = null;
      avgSeriesRef.current = null;
    };
  }, [mode, precision]);

  useEffect(() => {
    if (!mainSeriesRef.current || !avgSeriesRef.current || candles.length === 0) {
      return;
    }

    if (mode === "line") {
      (mainSeriesRef.current as ISeriesApi<"Area">).setData(
        candles.map((c) => ({ time: c.time, value: c.close }))
      );
    } else {
      (mainSeriesRef.current as ISeriesApi<"Candlestick">).setData(
        candles.map((c) => ({
          time: c.time,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        }))
      );
    }

    if (stats) {
      avgSeriesRef.current.setData(
        candles.map((c) => ({ time: c.time, value: stats.avg }))
      );
    }

    // Marca barras suspeitas com um ponto âmbar; o valor original permanece na série.
    const markers = candles
      .filter((c) => c.anomaly)
      .map((c) => ({
        time: c.time,
        position: "aboveBar" as const,
        color: "#f59e0b",
        shape: "circle" as const,
        text: "!",
      }));
    (mainSeriesRef.current as ISeriesApi<"Area">).setMarkers(markers);

    chartRef.current?.timeScale().fitContent();
  }, [candles, mode, stats]);

  const formatVal = (val: number): string =>
    `${currencyPrefix}${val.toFixed(precision).replace(".", ",")}`;

  const diffAbs = stats ? Math.abs(stats.diffPercent) : 0;
  const positionLabel = stats
    ? Math.abs(stats.diffPercent) < 0.15
      ? `${title} opera em linha com a média do período.`
      : stats.diffPercent > 0
        ? `${title} está ${diffAbs.toFixed(2).replace(".", ",")}% acima da média do período.`
        : `${title} está ${diffAbs.toFixed(2).replace(".", ",")}% abaixo da média do período.`
    : null;

  return (
    <section
      className={`flex flex-col border border-zinc-800 bg-zinc-950 rounded-sm overflow-hidden ${className}`}
    >
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-zinc-800 bg-zinc-900/60 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <h3 className="text-xs font-bold text-zinc-100 truncate">{title}</h3>
          {originBadge && (
            <span className="text-[9.5px] font-semibold uppercase tracking-wider px-1.5 py-0.2 rounded border border-sky-500/30 bg-sky-500/10 text-sky-300 shrink-0">
              {originBadge}
            </span>
          )}
          {subtitle && (
            <span className="text-[11px] text-zinc-400 truncate hidden sm:inline">
              {subtitle}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {headerRight}
          <div className="inline-flex rounded-xs border border-zinc-800 bg-zinc-950 p-0.5 text-[10px]">
            <button
              type="button"
              onClick={() => setMode("line")}
              className={`px-1.5 py-0.5 rounded-xs transition-colors cursor-pointer ${
                mode === "line"
                  ? "bg-zinc-800 text-zinc-100 font-semibold"
                  : "text-zinc-500 hover:text-zinc-300"
              }`}
            >
              Linha
            </button>
            <button
              type="button"
              onClick={() => setMode("candles")}
              className={`px-1.5 py-0.5 rounded-xs transition-colors cursor-pointer ${
                mode === "candles"
                  ? "bg-zinc-800 text-zinc-100 font-semibold"
                  : "text-zinc-500 hover:text-zinc-300"
              }`}
            >
              Velas
            </button>
          </div>
        </div>
      </div>

      {candles.length === 0 && (
        <div className="px-3 py-1 text-[11px] text-amber-300/90 bg-amber-500/5 border-b border-amber-500/20 shrink-0">
          {historyWarning ?? "Histórico indisponível no momento."}
        </div>
      )}

      {subHeader}

      {anomalyCount > 0 && (
        <div
          className="px-3 py-1 text-[10.5px] text-amber-300/90 bg-amber-500/5 border-b border-amber-500/20 shrink-0"
          title="Barras com movimento atípico em relação aos vizinhos ou pavio desproporcional. Os valores originais da fonte foram mantidos."
        >
          ! {anomalyCount} barra(s) com movimento atípico sinalizada(s). Valores originais mantidos.
        </div>
      )}

      <div ref={containerRef} className="w-full flex-1 min-h-[100px]" />

      {stats && (
        <div className="px-3 py-1.5 border-t border-zinc-800/90 bg-zinc-900/35 shrink-0">
          <div className="grid grid-cols-3 gap-2 text-[11px] pb-1 border-b border-zinc-800/60">
            <div>
              <span className="text-zinc-500 block text-[10px]">Mínima</span>
              <span className="font-mono font-semibold text-zinc-200 tabular-nums">
                {formatVal(stats.min)}
              </span>
            </div>
            <div>
              <span className="text-amber-400/90 block text-[10px]">
                Média (tracejada)
              </span>
              <span className="font-mono font-semibold text-amber-300 tabular-nums">
                {formatVal(stats.avg)}
              </span>
            </div>
            <div className="text-right">
              <span className="text-zinc-500 block text-[10px]">Máxima</span>
              <span className="font-mono font-semibold text-zinc-200 tabular-nums">
                {formatVal(stats.max)}
              </span>
            </div>
          </div>
          {positionLabel && (
            <p className="text-[11px] text-zinc-300 pt-1">{positionLabel}</p>
          )}
        </div>
      )}
    </section>
  );
}

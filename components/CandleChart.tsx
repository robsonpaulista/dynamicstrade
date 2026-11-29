"use client";

import { useEffect, useRef } from "react";
import {
  ColorType,
  CrosshairMode,
  createChart,
  type IChartApi,
  type ISeriesApi,
} from "lightweight-charts";
import type { CandlePoint } from "@/lib/types";

interface CandleChartProps {
  title: string;
  subtitle?: string;
  candles: CandlePoint[];
  precision?: number;
  className?: string;
}

export function CandleChart({
  title,
  subtitle,
  candles,
  precision = 2,
  className = "",
}: CandleChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const chart = createChart(container, {
      width: container.clientWidth,
      height: Math.max(container.clientHeight, 160),
      layout: {
        background: { type: ColorType.Solid, color: "#09090b" },
        textColor: "#a1a1aa",
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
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

    const candlestickSeries = chart.addCandlestickSeries({
      upColor: "#10b981",
      downColor: "#f43f5e",
      borderVisible: false,
      wickUpColor: "#10b981",
      wickDownColor: "#f43f5e",
      priceFormat: {
        type: "price",
        precision,
        minMove: Number((1 / 10 ** precision).toFixed(precision)),
      },
    });

    chartRef.current = chart;
    seriesRef.current = candlestickSeries;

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
      seriesRef.current = null;
    };
  }, [precision]);

  useEffect(() => {
    if (!seriesRef.current || candles.length === 0) return;

    seriesRef.current.setData(
      candles.map((c) => ({
        time: c.time,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }))
    );

    chartRef.current?.timeScale().fitContent();
  }, [candles]);

  const lastCandle = candles[candles.length - 1];

  return (
    <section
      className={`flex flex-col border border-zinc-800 bg-zinc-950 rounded-sm overflow-hidden ${className}`}
    >
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-zinc-800 bg-zinc-900/60 font-mono shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <h3 className="text-xs font-bold text-zinc-100 truncate">{title}</h3>
          {subtitle && (
            <span className="text-[11px] text-zinc-500 truncate">
              {subtitle}
            </span>
          )}
        </div>
        {lastCandle && (
          <div className="text-[11px] text-zinc-400 tabular-nums shrink-0">
            O:{lastCandle.open.toFixed(precision)} H:
            {lastCandle.high.toFixed(precision)} L:
            {lastCandle.low.toFixed(precision)} C:
            <strong className="text-zinc-100">
              {lastCandle.close.toFixed(precision)}
            </strong>
          </div>
        )}
      </div>

      <div ref={containerRef} className="w-full flex-1 min-h-[160px]" />
    </section>
  );
}

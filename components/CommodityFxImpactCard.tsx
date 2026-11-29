"use client";

import { useMemo } from "react";
import { Layers } from "lucide-react";
import { formatPercent, getChangeColorClass } from "@/lib/format";
import type { CandlePoint } from "@/lib/types";

interface CommodityFxImpactCardProps {
  commodityTitle: string;
  rangeLabel: string;
  commodityCandles: CandlePoint[];
  usdCandles: CandlePoint[];
}

function calcSeriesChange(candles: CandlePoint[]): number | null {
  if (candles.length < 2) return null;
  const first = candles[0]?.close ?? 0;
  const last = candles[candles.length - 1]?.close ?? 0;
  if (first <= 0 || last <= 0) return null;
  return ((last - first) / first) * 100;
}

export function CommodityFxImpactCard({
  commodityTitle,
  rangeLabel,
  commodityCandles,
  usdCandles,
}: CommodityFxImpactCardProps) {
  const metrics = useMemo(() => {
    const commChange = calcSeriesChange(commodityCandles);
    const fxChange = calcSeriesChange(usdCandles);
    if (commChange === null || fxChange === null) return null;

    const combinedBrl =
      ((1 + commChange / 100) * (1 + fxChange / 100) - 1) * 100;
    return { commChange, fxChange, combinedBrl };
  }, [commodityCandles, usdCandles]);

  if (!metrics) return null;

  return (
    <section className="border border-amber-500/30 bg-zinc-950 rounded-sm px-3 py-1.5 shrink-0">
      <div className="flex items-center justify-between gap-2 mb-1">
        <div className="flex items-center gap-1.5">
          <Layers className="h-3.5 w-3.5 text-amber-400" />
          <span className="text-[10.5px] font-semibold uppercase tracking-wider text-amber-300">
            Impacto no Custo em Reais · {commodityTitle} ({rangeLabel})
          </span>
        </div>
        <span className="text-[10px] text-zinc-500 hidden sm:inline">
          Commodity USD × USD/BRL
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2 text-xs">
        <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-xs px-2 py-1">
          <span className="block text-[10px] text-zinc-400">
            {commodityTitle} (USD)
          </span>
          <span
            className={`font-mono font-bold tabular-nums ${getChangeColorClass(
              metrics.commChange
            )}`}
          >
            {formatPercent(metrics.commChange)}
          </span>
        </div>

        <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-xs px-2 py-1">
          <span className="block text-[10px] text-zinc-400">
            Dólar (USD/BRL)
          </span>
          <span
            className={`font-mono font-bold tabular-nums ${getChangeColorClass(
              metrics.fxChange
            )}`}
          >
            {formatPercent(metrics.fxChange)}
          </span>
        </div>

        <div className="bg-zinc-900 border border-amber-500/30 rounded-xs px-2 py-1">
          <span className="block text-[10px] text-amber-300/90">
            Custo em BRL
          </span>
          <span
            className={`font-mono font-bold tabular-nums ${
              metrics.combinedBrl === 0
                ? "text-zinc-300"
                : metrics.combinedBrl < 0
                  ? "text-emerald-400"
                  : "text-rose-400"
            }`}
          >
            {formatPercent(metrics.combinedBrl)}
          </span>
        </div>
      </div>
    </section>
  );
}

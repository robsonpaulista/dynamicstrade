"use client";

import {
  formatFx,
  formatPercent,
  formatPoints,
  getChangeBgClass,
} from "@/lib/format";
import type { FxRate, IndexQuote, MarketStatus } from "@/lib/types";
import { StatusBadge } from "./StatusBadge";

interface TickerBarProps {
  fxRates: FxRate[];
  indices: IndexQuote[];
  marketStatus: MarketStatus;
  secondsAgo: number;
  isRefreshing: boolean;
  onRefresh: () => void;
}

export function TickerBar({
  fxRates,
  indices,
  marketStatus,
  secondsAgo,
  isRefreshing,
  onRefresh,
}: TickerBarProps) {
  const usd = fxRates.find((r) => r.code === "USD-BRL");
  const eur = fxRates.find((r) => r.code === "EUR-BRL");
  const ibov = indices.find((i) => i.symbol === "^BVSP");
  const sp500 = indices.find((i) => i.symbol === "^GSPC");

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-800 bg-zinc-950/95 backdrop-blur px-3 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 font-mono text-xs">
          <div className="flex items-center pr-2.5 border-r border-zinc-800">
            <span className="inline-flex items-center px-2 py-0.5 rounded-xs bg-amber-500 text-zinc-950 font-black tracking-wider text-xs leading-none">
              DYNAMICS TRADE
            </span>
          </div>

          <TickerItem
            label="USD/BRL"
            value={usd ? `R$ ${formatFx(usd.bid)}` : "—"}
            change={usd?.changePercent ?? null}
          />
          <TickerItem
            label="IBOV"
            value={ibov ? `${formatPoints(ibov.price)} pts` : "—"}
            change={ibov?.changePercent ?? null}
          />
          <TickerItem
            label="S&P 500"
            value={sp500 ? formatPoints(sp500.price) : "—"}
            change={sp500?.changePercent ?? null}
          />
          <TickerItem
            label="EUR/BRL"
            value={eur ? `R$ ${formatFx(eur.bid)}` : "—"}
            change={eur?.changePercent ?? null}
          />
        </div>

        <StatusBadge
          marketStatus={marketStatus}
          secondsAgo={secondsAgo}
          isRefreshing={isRefreshing}
          onRefresh={onRefresh}
        />
      </div>
    </header>
  );
}

interface TickerItemProps {
  label: string;
  value: string;
  change: number | null;
}

function TickerItem({ label, value, change }: TickerItemProps) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-zinc-400 font-semibold">{label}</span>
      <span className="text-zinc-100 font-semibold tabular-nums">{value}</span>
      <span
        className={`px-1.5 py-0.5 rounded text-[11px] font-semibold tabular-nums ${getChangeBgClass(
          change
        )}`}
      >
        {formatPercent(change)}
      </span>
    </div>
  );
}

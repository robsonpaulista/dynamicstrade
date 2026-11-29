"use client";

import { RefreshCw } from "lucide-react";
import type { MarketStatus } from "@/lib/types";

interface StatusBadgeProps {
  marketStatus: MarketStatus;
  secondsAgo: number;
  isRefreshing: boolean;
  onRefresh: () => void;
}

export function StatusBadge({
  marketStatus,
  secondsAgo,
  isRefreshing,
  onRefresh,
}: StatusBadgeProps) {
  return (
    <div className="flex items-center gap-2 text-xs font-mono shrink-0">
      <span
        title={marketStatus.detail}
        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border ${
          marketStatus.isOpen
            ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
            : "border-zinc-700 bg-zinc-900 text-zinc-400"
        }`}
      >
        <span
          className={`h-1.5 w-1.5 rounded-full ${
            marketStatus.isOpen ? "bg-emerald-400 animate-pulse" : "bg-zinc-500"
          }`}
        />
        {marketStatus.label}
      </span>

      <span className="text-zinc-400 hidden sm:inline">
        atualizado há <strong className="text-zinc-200">{secondsAgo}s</strong>
      </span>

      <button
        type="button"
        onClick={onRefresh}
        disabled={isRefreshing}
        title="Atualizar agora"
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 hover:text-white disabled:opacity-50 transition-colors cursor-pointer"
      >
        <RefreshCw className={`h-3 w-3 ${isRefreshing ? "animate-spin" : ""}`} />
        <span className="hidden md:inline">Atualizar</span>
      </button>
    </div>
  );
}

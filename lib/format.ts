import type { MarketStatus } from "./types";

const brlFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const usdFormatter = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const fxFormatter = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 4,
  maximumFractionDigits: 4,
});

const pointsFormatter = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export function formatBRL(value: number): string {
  return brlFormatter.format(value);
}

export function formatUSD(value: number): string {
  return `US$ ${usdFormatter.format(value)}`;
}

export function formatUSc(value: number): string {
  return `US¢ ${usdFormatter.format(value)}`;
}

export function formatFx(value: number): string {
  return fxFormatter.format(value);
}

export function formatPoints(value: number): string {
  return pointsFormatter.format(value);
}

export function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2).replace(".", ",")}%`;
}

export function formatVolume(volume: number): string {
  if (!volume || Number.isNaN(volume)) return "—";
  if (volume >= 1_000_000_000) {
    return `${(volume / 1_000_000_000).toFixed(2).replace(".", ",")}B`;
  }
  if (volume >= 1_000_000) {
    return `${(volume / 1_000_000).toFixed(2).replace(".", ",")}M`;
  }
  if (volume >= 1_000) {
    return `${(volume / 1_000).toFixed(1).replace(".", ",")}K`;
  }
  return String(volume);
}

export function formatBrasiliaTime(isoDate: string | null | undefined): string {
  if (!isoDate) return "—";
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
  }).format(parsed);
}

export function getChangeColorClass(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value) || value === 0) {
    return "text-zinc-400";
  }
  return value > 0 ? "text-emerald-400" : "text-rose-400";
}

export function getChangeBgClass(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value) || value === 0) {
    return "bg-zinc-800/70 text-zinc-300";
  }
  return value > 0
    ? "bg-emerald-500/15 text-emerald-400"
    : "bg-rose-500/15 text-rose-400";
}

/**
 * Pregão regular da B3: segunda a sexta, 10h00 às 17h55 (America/Sao_Paulo).
 */
export function getB3MarketStatus(now: Date = new Date()): MarketStatus {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const parts = formatter.formatToParts(now);
  const weekday = parts.find((p) => p.type === "weekday")?.value ?? "Mon";
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");

  const isWeekend = weekday === "Sat" || weekday === "Sun";
  const totalMinutes = hour * 60 + minute;
  const openMinutes = 10 * 60;
  const closeMinutes = 17 * 60 + 55;

  if (!isWeekend && totalMinutes >= openMinutes && totalMinutes <= closeMinutes) {
    return {
      isOpen: true,
      label: "B3 ABERTA",
      detail: "Pregão regular (10h00–17h55 BRT)",
    };
  }

  return {
    isOpen: false,
    label: "B3 FECHADA",
    detail: isWeekend
      ? "Fim de semana (reabre seg 10h00 BRT)"
      : "Fora do pregão (10h00–17h55 BRT)",
  };
}

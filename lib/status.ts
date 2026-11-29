import { getB3MarketStatus } from "./format";
import type { DataFreshness, DataStatus, QueryStatus } from "./types";

/** Ações B3: atraso de ~15 min durante o pregão; fechamento fora dele. */
export function getStockStatus(now: Date = new Date()): DataStatus {
  return getB3MarketStatus(now).isOpen ? "delayed" : "close";
}

/** Yahoo Finance: `marketState` REGULAR indica pregão com atraso; qualquer outro estado é fechamento. */
export function getYahooStatus(marketState: string | undefined): DataStatus {
  return marketState === "REGULAR" ? "delayed" : "close";
}

/** Câmbio: dado recente se a cotação tiver até 15 min; caso contrário, último fechamento. */
export function getFxStatus(
  timestampIso: string,
  now: Date = new Date()
): DataStatus {
  const ts = new Date(timestampIso).getTime();
  if (Number.isNaN(ts)) return "unavailable";
  const ageMinutes = (now.getTime() - ts) / 60_000;
  return ageMinutes <= 15 ? "live" : "close";
}

/**
 * Classifica o resultado operacional da consulta separadamente de fonte e atualidade.
 */
export function resolveQueryStatus(
  requested: number,
  received: number,
  hadError = false
): QueryStatus {
  if (requested <= 0) {
    return hadError ? "error" : received > 0 ? "success" : "unavailable";
  }
  if (received <= 0) {
    return hadError ? "error" : "unavailable";
  }
  if (received < requested) {
    return "partial";
  }
  return "success";
}

/**
 * Deriva a atualidade agregada de um conjunto de cotações.
 * Nunca retorna "realtime" porque as fontes gratuitas atuais não dão essa garantia.
 */
export function deriveFreshness(
  statuses: readonly DataStatus[],
  fromStaleCache = false
): DataFreshness {
  if (fromStaleCache) return "stale";
  const valid = statuses.filter((s) => s !== "unavailable");
  if (valid.length === 0) return "unknown";
  if (valid.some((s) => s === "cache")) return "stale";
  if (valid.some((s) => s === "delayed" || s === "live")) return "delayed";
  if (valid.every((s) => s === "close")) return "closing";
  return "unknown";
}

import type { CandlePoint } from "./types";

const MONTH_LABELS = [
  "Jan",
  "Fev",
  "Mar",
  "Abr",
  "Mai",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Out",
  "Nov",
  "Dez",
] as const;

export interface MonthlySeasonalityPoint {
  monthIndex: number;
  label: string;
  /** Variação acumulada desde janeiro (média dos anos completos anteriores). */
  avgPct: number | null;
  /** Preço médio absoluto dos anos completos anteriores neste mês. */
  avgPrice: number | null;
  /** Mínima dos anos completos anteriores neste mês. */
  minPct: number | null;
  /** Máxima dos anos completos anteriores neste mês. */
  maxPct: number | null;
  /** Variação acumulada do ano corrente neste mês. */
  currentPct: number | null;
  /** Preço absoluto do ano corrente neste mês. */
  currentPrice: number | null;
}

export interface HistoricalPositioning {
  currentPrice: number;
  /** Percentil estatístico (0..100): % de observações estritamente abaixo do atual. */
  percentile: number;
  /** Posição linear na faixa Mín–Máx (0..100), distinta do percentil estatístico. */
  rangePositionPct: number;
  median: number;
  /** Distância da mediana (% para preços, p.p. para séries de taxa como Selic/IPCA). */
  distanceFromMedian: number;
  /** Variação anual (% para preços, p.p. para séries de taxa). */
  yoyChange: number | null;
  /** Data efetiva do ponto usado na comparação YoY (YYYY-MM-DD). */
  yoyReferenceDate: string | null;
  /** Valor efetivo do ponto usado na comparação YoY. */
  yoyReferencePrice: number | null;
  /** Unidade das variações: "%" ou "p.p.". */
  deltaUnit: "%" | "p.p.";
  minPrice: number;
  maxPrice: number;
  sampleSize: number;
}

export interface HistoricalIntelligenceResult {
  sufficientData: boolean;
  reason?: string;
  currentYear: number;
  completePriorYears: number[];
  anomalyCount: number;
  monthly: MonthlySeasonalityPoint[];
  positioning: HistoricalPositioning | null;
}

export interface HistoricalIntelligenceOptions {
  referenceYear?: number;
  /** True para séries já expressas em taxa (ex.: Selic, IPCA 12m) -> usa p.p. */
  isRateSeries?: boolean;
  /**
   * Permite calcular sazonalidade em séries recentes (ex.: Feijão CEPEA/CNA,
   * lançado em set/2024) usando os anos anteriores disponíveis mesmo com menos
   * de 12 meses ou apenas 1 ano anterior. Padrão: false.
   */
  allowPartialHistory?: boolean;
}

/**
 * Converte uma série histórica em USD para BRL utilizando o câmbio histórico
 * da data correspondente (tolerância máxima de 7 dias) e o fator opcional de
 * unidade comercial brasileira. Nunca aplica o dólar atual ao passado.
 */
export function convertCandlesToHistoricalBrl(
  commodityCandles: CandlePoint[],
  usdCandles: CandlePoint[],
  unitMultiplier = 1
): CandlePoint[] {
  const validFx = usdCandles
    .filter((c) => Number.isFinite(c.close) && c.close > 0)
    .map((c) => ({
      ms: new Date(`${c.time}T12:00:00Z`).getTime(),
      close: c.close,
    }))
    .sort((a, b) => a.ms - b.ms);

  if (validFx.length === 0) return [];

  const maxToleranceMs = 7 * 24 * 60 * 60 * 1000;
  const converted: CandlePoint[] = [];

  for (const c of commodityCandles) {
    if (!Number.isFinite(c.close) || c.close <= 0) continue;
    const targetMs = new Date(`${c.time}T12:00:00Z`).getTime();

    // Busca o ponto de câmbio mais próximo da data do candle
    let bestFx: number | null = null;
    let minDiff = Infinity;
    for (const fx of validFx) {
      const diff = Math.abs(fx.ms - targetMs);
      if (diff < minDiff) {
        minDiff = diff;
        bestFx = fx.close;
      } else if (fx.ms > targetMs) {
        break;
      }
    }

    if (bestFx === null || minDiff > maxToleranceMs) continue;

    const scale = bestFx * unitMultiplier;
    converted.push({
      time: c.time,
      open: Number((c.open * scale).toFixed(2)),
      high: Number((c.high * scale).toFixed(2)),
      low: Number((c.low * scale).toFixed(2)),
      close: Number((c.close * scale).toFixed(2)),
      volume: c.volume,
      anomaly: c.anomaly,
    });
  }

  return converted;
}

function parseYearMonth(time: string): { year: number; month: number } | null {
  const parts = time.split("-");
  if (parts.length < 2) return null;
  const year = Number(parts[0]);
  const month = Number(parts[1]) - 1;
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    month < 0 ||
    month > 11
  ) {
    return null;
  }
  return { year, month };
}

function computeMedian(sorted: number[]): number {
  const n = sorted.length;
  if (n === 0) return 0;
  const mid = Math.floor(n / 2);
  if (n % 2 === 1) return sorted[mid]!;
  return (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/**
 * Calcula duas análises complementares a partir do histórico de candles:
 * 1) Sazonalidade: séries normalizadas (% acumulada desde o início de cada ano)
 *    comparando o ano corrente com a média e faixa dos anos completos anteriores (12 meses).
 * 2) Posicionamento: valores absolutos (percentil estatístico, posição Mín–Máx, mediana e YoY).
 */
export function computeHistoricalIntelligence(
  candles: CandlePoint[],
  optionsOrYear?: number | HistoricalIntelligenceOptions
): HistoricalIntelligenceResult {
  const options: HistoricalIntelligenceOptions =
    typeof optionsOrYear === "number"
      ? { referenceYear: optionsOrYear }
      : (optionsOrYear ?? {});
  const isRateSeries = options.isRateSeries ?? false;
  const allowPartialHistory = options.allowPartialHistory ?? false;

  const valid = candles
    .filter((c) => Number.isFinite(c.close) && c.close > 0)
    .sort((a, b) => a.time.localeCompare(b.time));

  const anomalyCount = valid.filter((c) => c.anomaly).length;

  const lastCandle = valid[valid.length - 1];
  const inferredYear = lastCandle
    ? parseYearMonth(lastCandle.time)?.year ?? new Date().getUTCFullYear()
    : options.referenceYear ?? new Date().getUTCFullYear();
  const currentYear = options.referenceYear ?? inferredYear;

  if (valid.length < 10) {
    return {
      sufficientData: false,
      reason:
        "Histórico insuficiente para calcular sazonalidade e posicionamento.",
      currentYear,
      completePriorYears: [],
      anomalyCount,
      monthly: MONTH_LABELS.map((label, monthIndex) => ({
        monthIndex,
        label,
        avgPct: null,
        avgPrice: null,
        minPct: null,
        maxPct: null,
        currentPct: null,
        currentPrice: null,
      })),
      positioning: null,
    };
  }

  // Agrupa por ano -> mês (último fechamento do mês) e guarda o 1º preço do ano como base
  const byYear = new Map<
    number,
    { firstClose: number; months: Map<number, number> }
  >();

  for (const candle of valid) {
    const ym = parseYearMonth(candle.time);
    if (!ym) continue;
    let bucket = byYear.get(ym.year);
    if (!bucket) {
      bucket = { firstClose: candle.close, months: new Map<number, number>() };
      byYear.set(ym.year, bucket);
    }
    bucket.months.set(ym.month, candle.close);
  }

  // Exige cobertura completa dos 12 meses (Jan–Dez) para considerar um ano completo
  const strictPriorYears = Array.from(byYear.entries())
    .filter(([year, data]) => year < currentYear && data.months.size === 12)
    .map(([year]) => year)
    .sort((a, b) => a - b)
    .slice(-5);

  const usedPartialFallback =
    allowPartialHistory && strictPriorYears.length < 2;

  const completePriorYears = usedPartialFallback
    ? Array.from(byYear.entries())
        .filter(([year, data]) => year < currentYear && data.months.size >= 1)
        .map(([year]) => year)
        .sort((a, b) => a - b)
        .slice(-5)
    : strictPriorYears;

  const currentBucket = byYear.get(currentYear);

  const monthly: MonthlySeasonalityPoint[] = MONTH_LABELS.map(
    (label, monthIndex) => {
      const priorValues: number[] = [];
      const priorPrices: number[] = [];
      for (const year of completePriorYears) {
        const bucket = byYear.get(year);
        const close = bucket?.months.get(monthIndex);
        if (bucket && close !== undefined && bucket.firstClose > 0) {
          const delta = isRateSeries
            ? close - bucket.firstClose
            : ((close - bucket.firstClose) / bucket.firstClose) * 100;
          priorValues.push(delta);
          priorPrices.push(close);
        }
      }

      const avgPct =
        priorValues.length > 0
          ? Number(
              (
                priorValues.reduce((acc, v) => acc + v, 0) / priorValues.length
              ).toFixed(2)
            )
          : null;
      const avgPrice =
        priorPrices.length > 0
          ? Number(
              (
                priorPrices.reduce((acc, v) => acc + v, 0) / priorPrices.length
              ).toFixed(2)
            )
          : null;
      const minPct =
        priorValues.length > 0
          ? Number(Math.min(...priorValues).toFixed(2))
          : null;
      const maxPct =
        priorValues.length > 0
          ? Number(Math.max(...priorValues).toFixed(2))
          : null;

      let currentPct: number | null = null;
      let currentMonthPrice: number | null = null;
      const currClose = currentBucket?.months.get(monthIndex);
      if (
        currentBucket &&
        currClose !== undefined &&
        currentBucket.firstClose > 0
      ) {
        const delta = isRateSeries
          ? currClose - currentBucket.firstClose
          : ((currClose - currentBucket.firstClose) /
              currentBucket.firstClose) *
            100;
        currentPct = Number(delta.toFixed(2));
        currentMonthPrice = Number(currClose.toFixed(2));
      }

      return {
        monthIndex,
        label,
        avgPct,
        avgPrice,
        minPct,
        maxPct,
        currentPct,
        currentPrice: currentMonthPrice,
      };
    }
  );

  // Posicionamento em valores absolutos
  const closes = valid.map((c) => c.close);
  const sortedCloses = [...closes].sort((a, b) => a - b);
  const currentPrice = lastCandle!.close;
  const belowCount = sortedCloses.filter((p) => p < currentPrice).length;
  const percentile = Math.round((belowCount / sortedCloses.length) * 100);
  const minPrice = sortedCloses[0]!;
  const maxPrice = sortedCloses[sortedCloses.length - 1]!;
  const rangePositionPct =
    maxPrice > minPrice
      ? Math.round(((currentPrice - minPrice) / (maxPrice - minPrice)) * 100)
      : 50;

  const median = computeMedian(sortedCloses);
  const distanceFromMedian = isRateSeries
    ? Number((currentPrice - median).toFixed(2))
    : median > 0
      ? Number((((currentPrice - median) / median) * 100).toFixed(2))
      : 0;

  // Variação anual (YoY): ponto mais próximo de exatamente 365 dias antes (tolerância de ±14 dias)
  const lastMs = new Date(`${lastCandle!.time}T12:00:00Z`).getTime();
  const targetYoYMs = lastMs - 365 * 24 * 60 * 60 * 1000;
  let closestYoY: CandlePoint | null = null;
  let minDiff = Infinity;
  for (const c of valid) {
    const ms = new Date(`${c.time}T12:00:00Z`).getTime();
    const diff = Math.abs(ms - targetYoYMs);
    if (diff < minDiff) {
      minDiff = diff;
      closestYoY = c;
    }
  }
  const maxYoYToleranceMs = 14 * 24 * 60 * 60 * 1000;
  const hasValidYoY =
    closestYoY !== null &&
    minDiff <= maxYoYToleranceMs &&
    closestYoY.close > 0;
  const yoyChange = hasValidYoY
    ? isRateSeries
      ? Number((currentPrice - closestYoY!.close).toFixed(2))
      : Number(
          (((currentPrice - closestYoY!.close) / closestYoY!.close) * 100).toFixed(
            2
          )
        )
    : null;
  const yoyReferenceDate = hasValidYoY ? closestYoY!.time : null;
  const yoyReferencePrice = hasValidYoY ? closestYoY!.close : null;

  const positioning: HistoricalPositioning = {
    currentPrice,
    percentile,
    rangePositionPct,
    median,
    distanceFromMedian,
    yoyChange,
    yoyReferenceDate,
    yoyReferencePrice,
    deltaUnit: isRateSeries ? "p.p." : "%",
    minPrice,
    maxPrice,
    sampleSize: sortedCloses.length,
  };

  if (completePriorYears.length < (usedPartialFallback ? 1 : 2)) {
    return {
      sufficientData: false,
      reason: `Apenas ${completePriorYears.length} ano(s) completo(s) de 12 meses disponível(is); mínimo de 2 anos para sazonalidade confiável.`,
      currentYear,
      completePriorYears,
      anomalyCount,
      monthly,
      positioning,
    };
  }

  return {
    sufficientData: true,
    reason: usedPartialFallback
      ? `Série recente (base parcial: ${completePriorYears.join(", ")}) — exibindo sazonalidade com os meses disponíveis.`
      : undefined,
    currentYear,
    completePriorYears,
    anomalyCount,
    monthly,
    positioning,
  };
}

"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle } from "lucide-react";
import {
  getCommodityBrUnit,
  getHistoryToBrUnitUsdFactor,
} from "@/lib/commodityUnits";
import { formatPercent, getChangeColorClass } from "@/lib/format";
import {
  computeHistoricalIntelligence,
  convertCandlesToHistoricalBrl,
} from "@/lib/seasonality";
import type {
  CandlePoint,
  HistoryResponse,
  SelectedAssetInfo,
} from "@/lib/types";
import {
  getCepeaMilhoHistory,
  getSymbolHistory,
} from "@/services/marketService";

interface SeasonalityPanelProps {
  asset: SelectedAssetInfo;
}

type CurrencyView = "usd" | "brl";

/** Série usada pelo painel (histórico Yahoo/BCB ou histórico próprio CEPEA). */
interface SeasonalityHistory {
  candles: CandlePoint[];
  interval: string;
  warning?: string;
}

/** Id do indicador CEPEA Milho (lib/cepea.ts). */
const CEPEA_MILHO_ID = 77;

function formatPriceValue(
  value: number,
  precision: number,
  currencyPrefix: string,
  suffix = ""
): string {
  const formatted = value.toLocaleString("pt-BR", {
    minimumFractionDigits: precision,
    maximumFractionDigits: precision,
  });
  return `${currencyPrefix}${formatted}${suffix}`;
}

function formatDelta(value: number | null, unit: "%" | "p.p."): string {
  if (value === null || !Number.isFinite(value)) return "—";
  if (unit === "%") return formatPercent(value);
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} p.p.`;
}

function formatYmdToBr(ymd: string): string {
  const parts = ymd.split("-");
  if (parts.length !== 3) return ymd;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function SeasonalityPanel({ asset }: SeasonalityPanelProps) {
  const [history, setHistory] = useState<SeasonalityHistory | null>(null);
  const [usdHistory, setUsdHistory] = useState<HistoryResponse | null>(null);
  const [currencyView, setCurrencyView] = useState<CurrencyView>("brl");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [hoveredMonth, setHoveredMonth] = useState<number | null>(null);

  const isRateSeries =
    asset.symbol === "BCB:SELIC" || asset.symbol === "BCB:IPCA12M";
  const isContinuousFuture = asset.symbol.endsWith("=F");
  // Milho CEPEA já vem em R$/saca 60 kg: não converte câmbio nem usa bolsa internacional.
  const isCepeaMilho = asset.cepeaIndicator?.id === CEPEA_MILHO_ID;
  const isCepeaFeijao =
    asset.cepeaIndicator?.id === 901 ||
    asset.cepeaIndicator?.id === 902 ||
    asset.cepeaIndicator?.id === 903;
  const canConvertBrl =
    Boolean(asset.isUsdCommodity) && !isCepeaMilho && !isCepeaFeijao;
  const brUnitSpec = useMemo(
    () => (canConvertBrl ? getCommodityBrUnit(asset.symbol) : null),
    [asset.symbol, canConvertBrl]
  );

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setErrorMsg(null);
    setHoveredMonth(null);
    setCurrencyView(canConvertBrl ? "brl" : "usd");

    const requests: Promise<unknown>[] = [
      isCepeaMilho
        ? getCepeaMilhoHistory(controller.signal).then((res) =>
            setHistory({
              candles: res.candles,
              interval: "1d",
              warning: res.warning,
            })
          )
        : getSymbolHistory(asset.symbol, "6y", "1wk", controller.signal).then(
            (res) => setHistory(res)
          ),
    ];

    if (canConvertBrl) {
      requests.push(
        getSymbolHistory("BRL=X", "6y", "1wk", controller.signal).then((res) =>
          setUsdHistory(res)
        )
      );
    } else {
      setUsdHistory(null);
    }

    Promise.all(requests)
      .then(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Não foi possível carregar o histórico de 5 anos."
        );
        setIsLoading(false);
      });

    return () => controller.abort();
  }, [asset.symbol, canConvertBrl, isCepeaMilho]);

  const effectiveCandles = useMemo(() => {
    const base = history?.candles ?? [];
    if (canConvertBrl && currencyView === "brl") {
      const factor = getHistoryToBrUnitUsdFactor(asset.symbol);
      return convertCandlesToHistoricalBrl(
        base,
        usdHistory?.candles ?? [],
        factor
      );
    }
    return base;
  }, [history, usdHistory, canConvertBrl, currencyView, asset.symbol]);

  const analysis = useMemo(
    () =>
      computeHistoricalIntelligence(effectiveCandles, {
        isRateSeries,
        allowPartialHistory: isCepeaFeijao,
      }),
    [effectiveCandles, isRateSeries, isCepeaFeijao]
  );

  const displayPrefix =
    canConvertBrl && currencyView === "brl" ? "R$ " : asset.currencyPrefix;
  const displaySuffix = isRateSeries ? "%" : "";
  const frequencyLabel =
    history?.interval === "1mo"
      ? "observações mensais"
      : history?.interval === "1wk"
        ? "observações semanais"
        : "observações diárias";

  // Escala SVG da curva sazonal
  const chartGeom = useMemo(() => {
    const width = 460;
    const height = 165;
    const padLeft = 42;
    const padRight = 14;
    const padTop = 14;
    const padBottom = 22;
    const innerW = width - padLeft - padRight;
    const innerH = height - padTop - padBottom;

    const allVals: number[] = [0];
    for (const m of analysis.monthly) {
      if (m.avgPct !== null) allVals.push(m.avgPct);
      if (m.minPct !== null) allVals.push(m.minPct);
      if (m.maxPct !== null) allVals.push(m.maxPct);
      if (m.currentPct !== null) allVals.push(m.currentPct);
    }

    const rawMin = Math.min(...allVals);
    const rawMax = Math.max(...allVals);
    const span = Math.max(2, rawMax - rawMin);
    const minVal = rawMin - span * 0.1;
    const maxVal = rawMax + span * 0.1;

    const xFor = (idx: number): number => padLeft + (idx / 11) * innerW;
    const yFor = (val: number): number =>
      padTop + ((maxVal - val) / (maxVal - minVal)) * innerH;

    const upperPts: string[] = [];
    const lowerPts: string[] = [];
    for (const m of analysis.monthly) {
      if (m.maxPct !== null && m.minPct !== null) {
        upperPts.push(`${xFor(m.monthIndex)},${yFor(m.maxPct)}`);
        lowerPts.unshift(`${xFor(m.monthIndex)},${yFor(m.minPct)}`);
      }
    }
    const bandPath =
      upperPts.length >= 2
        ? `M ${upperPts.join(" L ")} L ${lowerPts.join(" L ")} Z`
        : "";

    const avgPath = analysis.monthly
      .filter((m) => m.avgPct !== null)
      .map(
        (m, i) =>
          `${i === 0 ? "M" : "L"} ${xFor(m.monthIndex)},${yFor(m.avgPct!)}`
      )
      .join(" ");

    const currPath = analysis.monthly
      .filter((m) => m.currentPct !== null)
      .map(
        (m, i) =>
          `${i === 0 ? "M" : "L"} ${xFor(m.monthIndex)},${yFor(m.currentPct!)}`
      )
      .join(" ");

    return {
      width,
      height,
      padLeft,
      padRight,
      padTop,
      padBottom,
      minVal,
      maxVal,
      xFor,
      yFor,
      bandPath,
      avgPath,
      currPath,
      zeroY: yFor(0),
    };
  }, [analysis.monthly]);

  const activePoint =
    hoveredMonth !== null ? analysis.monthly[hoveredMonth] ?? null : null;

  const pos = analysis.positioning;
  const deltaUnit: "%" | "p.p." = isRateSeries ? "p.p." : "%";
  const yearsRangeLabel =
    analysis.completePriorYears.length > 0
      ? `${analysis.completePriorYears.length} anos completos de 12 meses (${analysis.completePriorYears[0]}–${analysis.completePriorYears[analysis.completePriorYears.length - 1]}) + ${analysis.currentYear}`
      : "Cobertura histórica insuficiente";

  return (
    <section className="flex-1 min-h-0 flex flex-col border border-zinc-800 bg-zinc-950 rounded-sm overflow-hidden">
      {/* Cabeçalho */}
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-zinc-900/70 border-b border-zinc-800 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-100 truncate">
              Inteligência Histórica · {asset.title}
            </h3>
            {canConvertBrl && (
              <span className="text-[9.5px] font-semibold uppercase tracking-wider px-1.5 py-0.2 rounded border border-sky-500/30 bg-sky-500/10 text-sky-300 shrink-0">
                Referência internacional
              </span>
            )}
            {isCepeaMilho && (
              <span className="text-[9.5px] font-semibold uppercase tracking-wider px-1.5 py-0.2 rounded border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 shrink-0">
                Brasil · CEPEA
              </span>
            )}
          </div>
          <p className="text-[10.5px] text-zinc-500 truncate">
            {asset.subtitle} · {yearsRangeLabel}
          </p>
        </div>

        {canConvertBrl && (
          <div className="inline-flex rounded-xs border border-zinc-800 bg-zinc-950 p-0.5 text-[10px] font-mono shrink-0">
            <button
              type="button"
              onClick={() => setCurrencyView("brl")}
              title={
                brUnitSpec
                  ? `Referência internacional convertida pelo USD/BRL de cada data para R$/${brUnitSpec.brUnit} (${brUnitSpec.conversionNote})`
                  : "Converte cada data histórica pelo dólar (USD/BRL) da mesma data"
              }
              className={`px-1.5 py-0.5 rounded-xs cursor-pointer transition-colors ${
                currencyView === "brl"
                  ? "bg-amber-500 text-zinc-950 font-semibold"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {brUnitSpec ? `R$ · ${brUnitSpec.brUnit}` : "R$ histórico"}
            </button>
            <button
              type="button"
              onClick={() => setCurrencyView("usd")}
              title="Referência internacional na moeda e unidade original da bolsa"
              className={`px-1.5 py-0.5 rounded-xs cursor-pointer transition-colors ${
                currencyView === "usd"
                  ? "bg-amber-500 text-zinc-950 font-semibold"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              US$ · Bolsa
            </button>
          </div>
        )}
      </div>

      {isLoading ? (
        <div className="flex-1 flex items-center justify-center text-xs text-zinc-400">
          Carregando série histórica de 5 anos completos...
        </div>
      ) : errorMsg || effectiveCandles.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-4 text-center gap-1.5">
          <AlertTriangle className="h-4 w-4 text-amber-400" />
          <p className="text-xs text-zinc-300">
            Histórico indisponível para {asset.title}
            {canConvertBrl && currencyView === "brl" ? " em R$ histórico" : ""}.
          </p>
          <p className="text-[11px] text-zinc-500">
            {errorMsg ??
              history?.warning ??
              "A fonte não retornou candles válidos."}
          </p>
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto p-3 flex flex-col gap-2.5">
          {analysis.anomalyCount > 0 && (
            <div className="px-2.5 py-1.5 rounded-xs bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-300 flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>
                {analysis.anomalyCount} barra(s) sinalizada(s) como suspeita(s)
                na série original (valores preservados).
              </span>
            </div>
          )}

          {/* Bloco 1: Sazonalidade (séries normalizadas) */}
          <div className="border border-zinc-800/80 bg-zinc-900/30 rounded-xs p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <div>
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-200">
                  Sazonalidade — comportamento no ano
                </h4>
                <p className="text-[10px] text-zinc-500">
                  Séries normalizadas ({deltaUnit} acumulado desde janeiro de
                  cada ano)
                </p>
              </div>
              <div className="flex items-center gap-3 text-[10px] text-zinc-400">
                <span className="inline-flex items-center gap-1">
                  <span className="w-3 h-0.5 bg-amber-400 inline-block" />
                  {analysis.currentYear}
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-3 h-0 border-t border-dashed border-sky-400 inline-block" />
                  Média anterior
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2 bg-sky-500/20 border border-sky-500/30 inline-block" />
                  Faixa
                </span>
              </div>
            </div>

            {!analysis.sufficientData ? (
              <p className="text-[11px] text-amber-300/90 py-4 text-center">
                {analysis.reason}
              </p>
            ) : (
              <>
                <svg
                  viewBox={`0 0 ${chartGeom.width} ${chartGeom.height}`}
                  className="w-full h-36 select-none"
                  role="img"
                  aria-label={`Curva de sazonalidade de ${asset.title}`}
                >
                  <line
                    x1={chartGeom.padLeft}
                    x2={chartGeom.width - chartGeom.padRight}
                    y1={chartGeom.zeroY}
                    y2={chartGeom.zeroY}
                    stroke="#3f3f46"
                    strokeDasharray="2 2"
                    strokeWidth="1"
                  />
                  <text
                    x={chartGeom.padLeft - 5}
                    y={chartGeom.zeroY + 3}
                    textAnchor="end"
                    className="fill-zinc-500 text-[9px] font-mono"
                  >
                    0{deltaUnit === "%" ? "%" : ""}
                  </text>
                  <text
                    x={chartGeom.padLeft - 5}
                    y={chartGeom.padTop + 6}
                    textAnchor="end"
                    className="fill-zinc-500 text-[9px] font-mono"
                  >
                    {`${chartGeom.maxVal > 0 ? "+" : ""}${Math.round(chartGeom.maxVal)}${deltaUnit === "%" ? "%" : ""}`}
                  </text>
                  <text
                    x={chartGeom.padLeft - 5}
                    y={chartGeom.height - chartGeom.padBottom}
                    textAnchor="end"
                    className="fill-zinc-500 text-[9px] font-mono"
                  >
                    {`${Math.round(chartGeom.minVal)}${deltaUnit === "%" ? "%" : ""}`}
                  </text>

                  {chartGeom.bandPath && (
                    <path
                      d={chartGeom.bandPath}
                      fill="rgba(56, 189, 248, 0.12)"
                    />
                  )}

                  {chartGeom.avgPath && (
                    <path
                      d={chartGeom.avgPath}
                      fill="none"
                      stroke="#38bdf8"
                      strokeWidth="1.5"
                      strokeDasharray="4 3"
                    />
                  )}

                  {chartGeom.currPath && (
                    <path
                      d={chartGeom.currPath}
                      fill="none"
                      stroke="#f59e0b"
                      strokeWidth="2"
                    />
                  )}

                  {analysis.monthly.map((m) => {
                    const x = chartGeom.xFor(m.monthIndex);
                    const isHovered = hoveredMonth === m.monthIndex;
                    return (
                      <g
                        key={m.label}
                        onMouseEnter={() => setHoveredMonth(m.monthIndex)}
                        onMouseLeave={() => setHoveredMonth(null)}
                        className="cursor-pointer"
                      >
                        <rect
                          x={x - 16}
                          y={chartGeom.padTop}
                          width={32}
                          height={
                            chartGeom.height -
                            chartGeom.padTop -
                            chartGeom.padBottom
                          }
                          fill={
                            isHovered
                              ? "rgba(255,255,255,0.04)"
                              : "transparent"
                          }
                        />
                        {isHovered && m.currentPct !== null && (
                          <circle
                            cx={x}
                            cy={chartGeom.yFor(m.currentPct)}
                            r={3.5}
                            fill="#f59e0b"
                          />
                        )}
                        <text
                          x={x}
                          y={chartGeom.height - 6}
                          textAnchor="middle"
                          className={`text-[9px] font-mono ${
                            isHovered ? "fill-amber-300" : "fill-zinc-500"
                          }`}
                        >
                          {m.label}
                        </text>
                      </g>
                    );
                  })}
                </svg>

                <div className="mt-1 min-h-4 text-[10.5px] font-mono text-zinc-400 flex flex-wrap items-center justify-between gap-x-2">
                  {activePoint ? (
                    <>
                      <span className="text-zinc-200 font-semibold">
                        {activePoint.label}
                      </span>
                      <span>
                        {analysis.currentYear}:{" "}
                        <strong className="text-amber-300">
                          {activePoint.currentPrice !== null
                            ? `${formatPriceValue(
                                activePoint.currentPrice,
                                asset.precision,
                                displayPrefix,
                                displaySuffix
                              )} (${formatDelta(activePoint.currentPct, deltaUnit)})`
                            : "—"}
                        </strong>{" "}
                        · Média:{" "}
                        <strong className="text-sky-300">
                          {activePoint.avgPrice !== null
                            ? `${formatPriceValue(
                                activePoint.avgPrice,
                                asset.precision,
                                displayPrefix,
                                displaySuffix
                              )} (${formatDelta(activePoint.avgPct, deltaUnit)})`
                            : formatDelta(activePoint.avgPct, deltaUnit)}
                        </strong>
                      </span>
                    </>
                  ) : (
                    <span>
                      Passe o mouse sobre os meses para ver valor e variação no
                      ano vs. média histórica.
                    </span>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Bloco 2: Posicionamento (valores absolutos) */}
          {pos && (
            <div className="border border-zinc-800/80 bg-zinc-900/30 rounded-xs p-2.5 flex flex-col gap-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-200">
                    Posicionamento — nível atual no histórico
                  </h4>
                  <p className="text-[10px] text-zinc-500">
                    Calculado sobre {pos.sampleSize} {frequencyLabel} absolutas
                    {canConvertBrl && currencyView === "brl"
                      ? " (convertidas pelo USD/BRL de cada data)"
                      : ""}
                  </p>
                </div>
                <div className="text-right font-mono shrink-0">
                  <div className="text-[9.5px] uppercase text-zinc-500">
                    Valor atual
                  </div>
                  <div className="text-sm font-bold text-amber-300">
                    {formatPriceValue(
                      pos.currentPrice,
                      asset.precision,
                      displayPrefix,
                      displaySuffix
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="px-2.5 py-1.5 rounded-xs border border-zinc-800 bg-zinc-950">
                  <div className="text-[10px] text-zinc-500 uppercase">
                    Percentil estatístico
                  </div>
                  <div className="font-mono text-base font-bold text-zinc-100">
                    {pos.percentile}º
                  </div>
                  <div className="text-[10px] text-zinc-500 leading-tight">
                    {pos.percentile}% das semanas abaixo
                  </div>
                </div>

                <div className="px-2.5 py-1.5 rounded-xs border border-zinc-800 bg-zinc-950">
                  <div className="text-[10px] text-zinc-500 uppercase">
                    Dist. da mediana
                  </div>
                  <div
                    className={`font-mono text-base font-bold ${getChangeColorClass(
                      pos.distanceFromMedian
                    )}`}
                  >
                    {formatDelta(pos.distanceFromMedian, pos.deltaUnit)}
                  </div>
                  <div className="text-[10px] text-zinc-500 font-mono truncate">
                    Med.{" "}
                    {formatPriceValue(
                      pos.median,
                      asset.precision,
                      displayPrefix,
                      displaySuffix
                    )}
                  </div>
                </div>

                <div className="px-2.5 py-1.5 rounded-xs border border-zinc-800 bg-zinc-950">
                  <div className="text-[10px] text-zinc-500 uppercase">
                    Variação anual
                  </div>
                  <div
                    className={`font-mono text-base font-bold ${getChangeColorClass(
                      pos.yoyChange
                    )}`}
                  >
                    {formatDelta(pos.yoyChange, pos.deltaUnit)}
                  </div>
                  <div className="text-[10px] text-zinc-500 font-mono truncate">
                    {pos.yoyReferenceDate && pos.yoyReferencePrice !== null
                      ? `${formatPriceValue(
                          pos.yoyReferencePrice,
                          asset.precision,
                          displayPrefix,
                          displaySuffix
                        )} · ${formatYmdToBr(pos.yoyReferenceDate)}`
                      : "Sem par há 12m"}
                  </div>
                </div>
              </div>

              {/* Barra de posição linear na faixa Mín–Máx (distinta do percentil estatístico) */}
              <div>
                <div className="flex items-center justify-between text-[10px] font-mono text-zinc-500 mb-1">
                  <span>
                    Mín:{" "}
                    {formatPriceValue(
                      pos.minPrice,
                      asset.precision,
                      displayPrefix,
                      displaySuffix
                    )}
                  </span>
                  <span className="text-zinc-300">
                    Posição na faixa (Mín–Máx):{" "}
                    <strong className="text-amber-300">
                      {pos.rangePositionPct}%
                    </strong>
                  </span>
                  <span>
                    Máx:{" "}
                    {formatPriceValue(
                      pos.maxPrice,
                      asset.precision,
                      displayPrefix,
                      displaySuffix
                    )}
                  </span>
                </div>
                <div className="relative h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className="absolute inset-y-0 left-0 bg-amber-500/70 rounded-full"
                    style={{ width: `${pos.rangePositionPct}%` }}
                  />
                </div>
              </div>
            </div>
          )}

          <div className="text-[10px] text-zinc-500 leading-snug space-y-0.5">
            {isCepeaMilho && (
              <p className="text-zinc-400">
                Fonte: CEPEA/ESALQ, histórico próprio importado do arquivo
                oficial. Valores em R$/saca 60 kg à vista, sem conversão
                cambial.
              </p>
            )}
            {isContinuousFuture && (
              <p className="text-zinc-400">
                Nota: série baseada em contrato futuro contínuo ({asset.symbol}
                ); rolagem entre vencimentos pode gerar saltos pontuais.
              </p>
            )}
            <p>
              Padrões históricos não garantem movimentos futuros. Percentil
              estatístico mede frequência de observações; posição na faixa mede
              distância linear entre mínima e máxima.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}

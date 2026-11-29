import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeHistoricalIntelligence,
  convertCandlesToHistoricalBrl,
} from "../lib/seasonality";
import type { CandlePoint } from "../lib/types";

function makeMultiYearCandles(
  years: number[],
  baseMultiplierPerYear: number[]
): CandlePoint[] {
  const candles: CandlePoint[] = [];
  const monthlyFactors = [
    1.0, 1.02, 1.04, 1.06, 1.08, 1.1, 1.09, 1.07, 1.05, 1.04, 1.03, 1.02,
  ];
  years.forEach((year, yIdx) => {
    const base = baseMultiplierPerYear[yIdx] ?? 100;
    for (let m = 0; m < 12; m += 1) {
      const mm = String(m + 1).padStart(2, "0");
      const price = Number((base * monthlyFactors[m]!).toFixed(2));
      candles.push({
        time: `${year}-${mm}-15`,
        open: price,
        high: price,
        low: price,
        close: price,
      });
    }
  });
  return candles;
}

describe("Inteligência Histórica — Sazonalidade e Posicionamento", () => {
  it("1. Normaliza corretamente anos completos de 12 meses com patamares distintos", () => {
    const prior = makeMultiYearCandles(
      [2021, 2022, 2023, 2024, 2025],
      [50, 80, 120, 160, 200]
    );
    const current2026: CandlePoint[] = [
      { time: "2026-01-15", open: 100, high: 100, low: 100, close: 100 },
      { time: "2026-06-15", open: 115, high: 115, low: 115, close: 115 },
    ];

    const res = computeHistoricalIntelligence([...prior, ...current2026], {
      referenceYear: 2026,
    });

    assert.equal(res.sufficientData, true);
    assert.deepEqual(res.completePriorYears, [2021, 2022, 2023, 2024, 2025]);
    assert.equal(res.monthly[5]?.avgPct, 10);
    assert.equal(res.monthly[5]?.currentPct, 15);
  });

  it("2. Rejeita ano com apenas 10 meses como incompleto (exige 12 meses)", () => {
    const partialYear = makeMultiYearCandles([2024], [100]).slice(0, 10);
    const fullYear = makeMultiYearCandles([2025], [100]);
    const res = computeHistoricalIntelligence([...partialYear, ...fullYear], {
      referenceYear: 2026,
    });
    assert.deepEqual(res.completePriorYears, [2025]);
    assert.equal(res.sufficientData, false);
  });

  it("3. Converte commodity para R$ usando o câmbio histórico de cada data", () => {
    const comm: CandlePoint[] = [
      { time: "2025-01-10", open: 10, high: 10, low: 10, close: 10 },
      { time: "2026-01-10", open: 10, high: 10, low: 10, close: 10 },
    ];
    const fx: CandlePoint[] = [
      { time: "2025-01-10", open: 5.0, high: 5.0, low: 5.0, close: 5.0 },
      { time: "2026-01-10", open: 6.0, high: 6.0, low: 6.0, close: 6.0 },
    ];

    const brl = convertCandlesToHistoricalBrl(comm, fx);
    assert.equal(brl.length, 2);
    assert.equal(brl[0]?.close, 50);
    assert.equal(brl[1]?.close, 60);
  });

  it("4. Calcula percentil, posição Mín–Máx, YoY com data de referência e p.p. para séries de taxa", () => {
    const candles = makeMultiYearCandles([2023, 2024, 2025], [10, 12, 14]);
    const prevDec = candles.find((c) => c.time === "2025-12-15")!;
    const currVal = Number((prevDec.close - 1.5).toFixed(2));
    candles.push({
      time: "2026-12-15",
      open: currVal,
      high: currVal,
      low: currVal,
      close: currVal,
    });

    const rateRes = computeHistoricalIntelligence(candles, {
      referenceYear: 2026,
      isRateSeries: true,
    });
    assert.ok(rateRes.positioning);
    assert.equal(rateRes.positioning.deltaUnit, "p.p.");
    assert.equal(rateRes.positioning.yoyChange, -1.5);
    assert.equal(rateRes.positioning.yoyReferenceDate, "2025-12-15");
    assert.ok(
      rateRes.positioning.rangePositionPct >= 0 &&
        rateRes.positioning.rangePositionPct <= 100
    );
  });
});

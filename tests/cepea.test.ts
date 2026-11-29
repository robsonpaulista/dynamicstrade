import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  deriveCepeaFreshness,
  filterCepeaCandlesByRange,
  parseBrDateToIso,
  toCepeaCandles,
} from "../lib/cepea-history";
import { computeHistoricalIntelligence } from "../lib/seasonality";

describe("CEPEA histórico (banco próprio)", () => {
  it("ordena por data, descarta preços inválidos e cria OHLC iguais ao preço diário", () => {
    const candles = toCepeaCandles([
      { time: "2024-03-02", priceBrl: 70.5, priceUsd: null },
      { time: "2024-03-01", priceBrl: 69.1, priceUsd: null },
      { time: "2024-03-03", priceBrl: 0, priceUsd: null },
      { time: "2024-03-04", priceBrl: Number.NaN, priceUsd: null },
      { time: "04/03/2024", priceBrl: 71, priceUsd: null },
    ]);

    assert.deepEqual(
      candles.map((c) => c.time),
      ["2024-03-01", "2024-03-02"]
    );
    const first = candles[0]!;
    assert.equal(first.open, 69.1);
    assert.equal(first.high, 69.1);
    assert.equal(first.low, 69.1);
    assert.equal(first.close, 69.1);
  });

  it("classifica atualidade: até 4 dias é fechamento recente, depois é defasado", () => {
    const now = new Date("2026-11-29T12:00:00Z");
    assert.equal(deriveCepeaFreshness("2026-11-27", now), "closing");
    assert.equal(deriveCepeaFreshness("2026-11-20", now), "stale");
    assert.equal(deriveCepeaFreshness(null, now), "unknown");
  });

  it("alimenta a sazonalidade com anos completos e sem conversão cambial", () => {
    const rows: { time: string; priceBrl: number; priceUsd: null }[] = [];
    for (let year = 2015; year <= 2025; year += 1) {
      for (let month = 1; month <= 12; month += 1) {
        for (const day of [1, 15]) {
          const mm = String(month).padStart(2, "0");
          const dd = String(day).padStart(2, "0");
          rows.push({
            time: `${year}-${mm}-${dd}`,
            priceBrl: 50 + month + (year - 2015),
            priceUsd: null,
          });
        }
      }
    }
    const result = computeHistoricalIntelligence(toCepeaCandles(rows), {
      referenceYear: 2026,
    });
    assert.equal(result.sufficientData, true);
    assert.deepEqual(result.completePriorYears, [2021, 2022, 2023, 2024, 2025]);
    assert.equal(result.currentYear, 2026);
    assert.equal(result.anomalyCount, 0);
  });

  it("recorta a série CEPEA conforme o período selecionado no gráfico", () => {
    const candles = toCepeaCandles([
      { time: "2020-01-02", priceBrl: 45, priceUsd: null },
      { time: "2025-11-27", priceBrl: 65, priceUsd: null },
      { time: "2026-08-27", priceBrl: 66, priceUsd: null },
      { time: "2026-11-20", priceBrl: 67, priceUsd: null },
      { time: "2026-11-27", priceBrl: 67.98, priceUsd: null },
    ]);

    assert.equal(filterCepeaCandlesByRange(candles, "5d").length, 2);
    assert.equal(filterCepeaCandlesByRange(candles, "3mo").length, 3);
    assert.equal(filterCepeaCandlesByRange(candles, "1y").length, 4);
    assert.equal(filterCepeaCandlesByRange(candles, "all").length, 5);
  });

  it("converte data brasileira dd/mm/aaaa para ISO e rejeita datas inválidas", () => {
    assert.equal(parseBrDateToIso("27/11/2026"), "2026-11-27");
    assert.equal(parseBrDateToIso("31/02/2026"), null);
    assert.equal(parseBrDateToIso("2026-11-27"), null);
    assert.equal(parseBrDateToIso(""), null);
  });
});

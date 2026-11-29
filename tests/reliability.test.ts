import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { clearCache, getCached, getStaleCached, setCached } from "../lib/cache";
import { fetchFxRates } from "../lib/fx";
import { buildRadarAnalysis } from "../lib/radar";
import {
  deriveFreshness,
  getFxStatus,
  getStockStatus,
  getYahooStatus,
  resolveQueryStatus,
} from "../lib/status";
import type {
  CandlePoint,
  CommodityQuote,
  FxRate,
  IndexQuote,
  StockQuote,
} from "../lib/types";
import { flagAnomalies } from "../lib/yahoo";

const originalFetch = globalThis.fetch;

function makeAwesomePayload(pairs: string[], unixSeconds: number): Record<string, unknown> {
  const map: Record<string, { code: string; name: string; bid: string }> = {
    USDBRL: { code: "USD", name: "Dólar Americano/Real Brasileiro", bid: "5.5500" },
    EURBRL: { code: "EUR", name: "Euro/Real Brasileiro", bid: "6.0200" },
    GBPBRL: { code: "GBP", name: "Libra Esterlina/Real Brasileiro", bid: "7.1000" },
    CNYBRL: { code: "CNY", name: "Yuan Chinês/Real Brasileiro", bid: "0.7700" },
    JPYBRL: { code: "JPY", name: "Iene Japonês/Real Brasileiro", bid: "0.0360" },
    ARSBRL: { code: "ARS", name: "Peso Argentino/Real Brasileiro", bid: "0.0052" },
  };
  const payload: Record<string, unknown> = {};
  for (const key of pairs) {
    const def = map[key];
    if (!def) continue;
    payload[key] = {
      code: def.code,
      codein: "BRL",
      name: def.name,
      high: def.bid,
      low: def.bid,
      varBid: "-0.05",
      pctChange: "-0.90",
      bid: def.bid,
      ask: def.bid,
      timestamp: String(unixSeconds),
    };
  }
  return payload;
}

describe("Confiabilidade e integridade dos dados — Dynamics Trade", () => {
  beforeEach(() => {
    clearCache();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    clearCache();
  });

  it("1. Fonte funcionando normalmente (FX completo, sem afirmar realtime)", async () => {
    const nowUnix = Math.floor(Date.now() / 1000);
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify(
          makeAwesomePayload(
            ["USDBRL", "EURBRL", "GBPBRL", "CNYBRL", "JPYBRL", "ARSBRL"],
            nowUnix
          )
        ),
        { status: 200 }
      )) as typeof fetch;

    const res = await fetchFxRates();
    assert.equal(res.source, "awesomeapi");
    assert.equal(res.status, "success");
    assert.equal(res.freshness, "delayed");
    assert.notEqual(res.freshness, "realtime");
    assert.equal(res.fromCache, false);
    assert.equal(res.requested, 6);
    assert.equal(res.received, 6);
    assert.equal(res.missing, 0);
    assert.equal(res.rates.length, 6);
    assert.equal(res.warning, undefined);
  });

  it("2. Falha parcial de símbolos (FX parcial + contrato de ações sem mascarar por índices)", async () => {
    const nowUnix = Math.floor(Date.now() / 1000);
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify(makeAwesomePayload(["USDBRL", "EURBRL"], nowUnix)),
        { status: 200 }
      )) as typeof fetch;

    const fxRes = await fetchFxRates();
    assert.equal(fxRes.status, "partial");
    assert.equal(fxRes.requested, 6);
    assert.equal(fxRes.received, 2);
    assert.equal(fxRes.missing, 4);
    assert.ok(fxRes.warning?.includes("2 de 6"));

    // Contrato: 20 ações pedidas, 16 recebidas -> partial; 0 recebidas -> unavailable (nunca success).
    assert.equal(resolveQueryStatus(20, 16), "partial");
    assert.equal(resolveQueryStatus(20, 0), "unavailable");
    assert.equal(resolveQueryStatus(20, 0, true), "error");
    assert.equal(resolveQueryStatus(20, 20), "success");
  });

  it("3. Falha completa do provedor sem cache retorna erro e zero dados simulados", async () => {
    globalThis.fetch = (async () => {
      throw new Error("ETIMEDOUT");
    }) as typeof fetch;

    const res = await fetchFxRates();
    assert.equal(res.source, "unavailable");
    assert.equal(res.status, "error");
    assert.equal(res.freshness, "unknown");
    assert.equal(res.fromCache, false);
    assert.equal(res.rates.length, 0);
    assert.equal(res.requested, 6);
    assert.equal(res.received, 0);
    assert.equal(res.missing, 6);
    assert.ok(res.warning?.includes("indisponível"));
  });

  it("4. Cache válido retorna fromCache=true mantendo dados sem nova chamada à rede", async () => {
    let calls = 0;
    const nowUnix = Math.floor(Date.now() / 1000);
    globalThis.fetch = (async () => {
      calls += 1;
      return new Response(
        JSON.stringify(
          makeAwesomePayload(
            ["USDBRL", "EURBRL", "GBPBRL", "CNYBRL", "JPYBRL", "ARSBRL"],
            nowUnix
          )
        ),
        { status: 200 }
      );
    }) as typeof fetch;

    const first = await fetchFxRates();
    assert.equal(first.fromCache, false);
    assert.equal(calls, 1);

    const second = await fetchFxRates();
    assert.equal(second.fromCache, true);
    assert.equal(second.status, "success");
    assert.equal(second.rates.length, 6);
    assert.equal(calls, 1);
  });

  it("5. Cache desatualizado (stale) em falha do provedor marca freshness='stale' e status='cache'", async () => {
    // Semeia um valor já expirado no cache (TTL negativo) para simular cache desatualizado.
    const oldIso = "2026-11-29T12:00:00.000Z";
    setCached(
      "fx:all",
      {
        rates: [
          {
            code: "USD-BRL",
            name: "Dólar Americano",
            bid: 5.55,
            ask: 5.551,
            change: -0.02,
            changePercent: -0.36,
            high: 5.6,
            low: 5.5,
            timestamp: oldIso,
            status: "live",
          },
        ],
        updatedAt: oldIso,
        source: "awesomeapi",
        status: "partial",
        freshness: "delayed",
        fromCache: false,
        requested: 6,
        received: 1,
        missing: 5,
      },
      -1000
    );

    assert.equal(getCached("fx:all"), null);
    assert.notEqual(getStaleCached("fx:all"), null);

    globalThis.fetch = (async () => {
      throw new Error("HTTP 503");
    }) as typeof fetch;

    const res = await fetchFxRates();
    assert.equal(res.fromCache, true);
    assert.equal(res.freshness, "stale");
    assert.equal(res.rates.length, 1);
    assert.equal(res.rates[0]?.status, "cache");
    assert.ok(res.warning?.includes("cache"));
  });

  it("6. Mercado fechado classifica status='close', freshness='closing' e Radar em 'Base de fechamento'", () => {
    // Domingo às 15:00 BRT -> B3 fechada
    const sunday = new Date("2026-11-29T18:00:00.000Z");
    assert.equal(getStockStatus(sunday), "close");
    assert.equal(getYahooStatus("CLOSED"), "close");
    assert.equal(getYahooStatus("POST"), "close");
    assert.equal(getYahooStatus("REGULAR"), "delayed");
    assert.equal(
      getFxStatus("2026-11-29T12:00:00.000Z", sunday),
      "close"
    );
    assert.equal(deriveFreshness(["close", "close"]), "closing");

    const closedQuoteTime = "2026-11-27T20:55:00.000Z";
    const generatedTime = "2026-11-29T22:00:00.000Z";

    const fx: FxRate[] = [
      {
        code: "USD-BRL",
        name: "Dólar",
        bid: 5.55,
        ask: 5.55,
        change: -0.05,
        changePercent: -0.9,
        high: 5.6,
        low: 5.5,
        timestamp: closedQuoteTime,
        status: "close",
      },
    ];
    const indices: IndexQuote[] = [
      {
        symbol: "^BVSP",
        label: "IBOV",
        price: 130000,
        changePercent: 0.4,
        updatedAt: closedQuoteTime,
        status: "close",
      },
      {
        symbol: "^GSPC",
        label: "S&P 500",
        price: 6000,
        changePercent: 0.5,
        updatedAt: closedQuoteTime,
        status: "close",
      },
    ];
    const commodities: CommodityQuote[] = [
      {
        symbol: "BZ=F",
        displayCode: "BRENT",
        name: "Petróleo Brent",
        unit: "barril",
        exchange: "ICE",
        currency: "USD",
        price: 80,
        priceUsd: 80,
        changeDay: 0.3,
        changeWeek: null,
        changeMonth: null,
        changeYear: null,
        updatedAt: closedQuoteTime,
        status: "close",
      },
      {
        symbol: "ZS=F",
        displayCode: "SOJA",
        name: "Soja",
        unit: "bushel",
        exchange: "CBOT",
        currency: "USD",
        price: 12.5,
        priceUsd: 12.5,
        changeDay: 0.4,
        changeWeek: null,
        changeMonth: null,
        changeYear: null,
        updatedAt: closedQuoteTime,
        status: "close",
      },
      {
        symbol: "ZC=F",
        displayCode: "MILHO",
        name: "Milho",
        unit: "bushel",
        exchange: "CBOT",
        currency: "USD",
        price: 4.5,
        priceUsd: 4.5,
        changeDay: -0.2,
        changeWeek: null,
        changeMonth: null,
        changeYear: null,
        updatedAt: closedQuoteTime,
        status: "close",
      },
    ];
    const quotes: StockQuote[] = [
      {
        symbol: "PETR4",
        shortName: "Petrobras",
        price: 38.5,
        changeDay: 1.2,
        changeWeek: null,
        changeMonth: null,
        changeYear: null,
        volume: 1000000,
        high: 39,
        low: 38,
        previousClose: 38,
        updatedAt: closedQuoteTime,
        status: "close",
      },
      {
        symbol: "VALE3",
        shortName: "Vale",
        price: 62.1,
        changeDay: -0.8,
        changeWeek: null,
        changeMonth: null,
        changeYear: null,
        volume: 1000000,
        high: 63,
        low: 61.5,
        previousClose: 62.6,
        updatedAt: closedQuoteTime,
        status: "close",
      },
    ];

    const analysis = buildRadarAnalysis({
      fxRates: fx,
      indices,
      commodities,
      quotes,
      generatedAt: generatedTime,
    });

    assert.equal(analysis.coverage, "complete");
    assert.equal(analysis.freshness, "closing");
    assert.equal(analysis.badge.label, "Base de fechamento");
    assert.equal(analysis.quotesRefAt, closedQuoteTime);
    assert.equal(analysis.generatedAt, generatedTime);
    assert.notEqual(analysis.quotesRefAt, analysis.generatedAt);
  });

  it("7. Histórico inexistente é classificado como unavailable com missing=1", () => {
    assert.equal(resolveQueryStatus(1, 0), "unavailable");
    assert.equal(deriveFreshness([]), "unknown");
  });

  it("8. Candle com anomalia (fixture isolada) é sinalizado SEM modificar OHLC original", () => {
    const fixture: CandlePoint[] = [
      { time: "2026-11-01", open: 100, high: 102, low: 99, close: 101 },
      // Spike isolado de fechamento (+80% fora dos vizinhos)
      { time: "2026-11-02", open: 101, high: 185, low: 100, close: 182 },
      { time: "2026-11-03", open: 102, high: 104, low: 100, close: 103 },
      // Pavio extremo (>25% abaixo do corpo)
      { time: "2026-11-04", open: 103, high: 105, low: 60, close: 104 },
      { time: "2026-11-05", open: 104, high: 106, low: 102, close: 105 },
    ];

    const originalSnapshot = structuredClone(fixture);
    const result = flagAnomalies(fixture);

    assert.equal(result.length, fixture.length);
    assert.equal(result[0]?.anomaly, undefined);
    assert.equal(result[1]?.anomaly, true);
    assert.equal(result[2]?.anomaly, undefined);
    assert.equal(result[3]?.anomaly, true);
    assert.equal(result[4]?.anomaly, undefined);

    // Garante que NENHUM valor OHLC foi alterado nem o array original mutado
    for (let i = 0; i < fixture.length; i += 1) {
      assert.deepEqual(fixture[i], originalSnapshot[i]);
      assert.equal(result[i]?.open, originalSnapshot[i]?.open);
      assert.equal(result[i]?.high, originalSnapshot[i]?.high);
      assert.equal(result[i]?.low, originalSnapshot[i]?.low);
      assert.equal(result[i]?.close, originalSnapshot[i]?.close);
    }
  });

  it("9. Resposta com dados incompletos protege o Radar contra conclusões falsas", () => {
    // Cenário A: Tudo indisponível
    const emptyAnalysis = buildRadarAnalysis({
      fxRates: [],
      indices: [],
      commodities: [],
      quotes: [],
    });
    assert.equal(emptyAnalysis.coverage, "unavailable");
    assert.equal(emptyAnalysis.badge.label, "Dados indisponíveis");
    assert.ok(emptyAnalysis.panorama.includes("Dados insuficientes"));
    assert.ok(emptyAnalysis.fxImpact.includes("indisponível"));
    assert.ok(emptyAnalysis.commoditiesText.includes("Dados insuficientes"));
    assert.equal(emptyAnalysis.panorama.includes("dólar estável"), false);
    assert.equal(emptyAnalysis.panorama.includes("Ibovespa misto"), false);

    // Cenário B: Apenas dólar disponível (cobertura parcial, sem commodities nem índices)
    const partialAnalysis = buildRadarAnalysis({
      fxRates: [
        {
          code: "USD-BRL",
          name: "Dólar",
          bid: 5.5582,
          ask: 5.559,
          change: -0.09,
          changePercent: -1.65,
          high: 5.65,
          low: 5.54,
          timestamp: "2026-11-29T18:00:00.000Z",
          status: "live",
        },
      ],
      indices: [],
      commodities: [],
      quotes: [],
    });
    assert.equal(partialAnalysis.coverage, "partial");
    assert.equal(partialAnalysis.badge.label, "Cobertura parcial");
    assert.ok(partialAnalysis.panorama.includes("Dólar em queda"));
    assert.ok(
      partialAnalysis.panorama.includes("últimas cotações disponíveis")
    );
    assert.equal(partialAnalysis.panorama.includes("Ibovespa"), false);
    assert.equal(partialAnalysis.panorama.includes("S&P 500"), false);
    assert.ok(partialAnalysis.commoditiesText.includes("Dados insuficientes"));
  });
});

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { clearCache } from "../lib/cache";
import {
  buildOfficialRecurringEvents,
  fetchEconomicCalendar,
  parseIbgeDate,
} from "../lib/calendar";
import { fetchMacroIndicators } from "../lib/macro";
import {
  classifyNewsTopic,
  fetchMarketNews,
  parseRssItems,
} from "../lib/news";

const originalFetch = globalThis.fetch;

describe("Inteligência Econômica — Macro, Calendário e Notícias", () => {
  beforeEach(() => {
    clearCache();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    clearCache();
  });

  it("1. Macro BCB retorna indicadores oficiais quando APIs respondem e cai em indisponível sem inventar dados", async () => {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("sgs.432")) {
        return new Response(
          JSON.stringify([{ data: "09/12/2026", valor: "13.75" }]),
          { status: 200 }
        );
      }
      if (url.includes("sgs.13522")) {
        return new Response(
          JSON.stringify([{ data: "01/10/2026", valor: "4.63" }]),
          { status: 200 }
        );
      }
      if (url.includes("C%C3%A2mbio")) {
        return new Response(
          JSON.stringify({
            value: [
              {
                Indicador: "Câmbio",
                Data: "2026-11-27",
                DataReferencia: "2026",
                Mediana: 5.55,
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          value: [
            {
              Indicador: "Selic",
              Data: "2026-11-27",
              DataReferencia: "2026",
              Mediana: 13.75,
            },
          ],
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    const okRes = await fetchMacroIndicators(
      new Date("2026-11-29T18:00:00.000Z")
    );
    assert.equal(okRes.source, "bcb");
    assert.equal(okRes.status, "success");
    assert.equal(okRes.requested, 4);
    assert.equal(okRes.received, 4);
    assert.equal(okRes.indicators.length, 4);

    // Falha completa sem cache
    clearCache();
    globalThis.fetch = (async () => {
      throw new Error("network down");
    }) as typeof fetch;

    const errRes = await fetchMacroIndicators(
      new Date("2026-11-29T18:00:00.000Z")
    );
    assert.equal(errRes.source, "unavailable");
    assert.equal(errRes.status, "error");
    assert.equal(errRes.indicators.length, 0);
  });

  it("2. Calendário econômico converte datas do IBGE e mantém agenda oficial em falha parcial", async () => {
    const parsed = parseIbgeDate("10/12/2026 09:00:00");
    assert.ok(parsed);
    assert.equal(parsed.timeLabel, "09:00 BRT");

    const recurring = buildOfficialRecurringEvents(
      new Date("2026-11-29T18:00:00.000Z")
    );
    assert.ok(recurring.some((e) => e.institution === "EIA"));
    assert.ok(recurring.some((e) => e.institution === "BCB"));
    assert.ok(recurring.some((e) => e.institution === "USDA"));

    globalThis.fetch = (async () => {
      throw new Error("IBGE timeout");
    }) as typeof fetch;

    const partial = await fetchEconomicCalendar(
      new Date("2026-11-29T18:00:00.000Z")
    );
    assert.equal(partial.source, "schedule");
    assert.equal(partial.status, "partial");
    assert.ok(partial.events.length > 0);
    assert.ok(partial.warning?.includes("IBGE indisponível"));
  });

  it("3. Parser RSS classifica temas corretamente e falha completa não inventa notícias", async () => {
    assert.equal(classifyNewsTopic("Dólar recua frente ao real"), "Câmbio");
    assert.equal(classifyNewsTopic("Copom decide taxa Selic hoje"), "Juros");
    assert.equal(classifyNewsTopic("Safra de soja avança no Brasil"), "Agro");
    assert.equal(
      classifyNewsTopic("Petróleo Brent sobe após estoques nos EUA"),
      "Energia"
    );

    const sampleXml = `
      <rss><channel>
        <item>
          <title><![CDATA[Dólar fecha em queda com fluxo estrangeiro - InfoMoney]]></title>
          <link>https://news.google.com/rss/articles/article-1</link>
          <pubDate>Sun, 29 Nov 2026 18:00:00 GMT</pubDate>
        </item>
        <item>
          <title><![CDATA[Soja sobe em Chicago com demanda externa - Canal Rural]]></title>
          <link>https://news.google.com/rss/articles/article-2</link>
          <pubDate>Sun, 29 Nov 2026 17:00:00 GMT</pubDate>
        </item>
      </channel></rss>
    `;
    const parsed = parseRssItems(sampleXml, "Fallback");
    assert.equal(parsed.length, 2);
    assert.equal(parsed[0]?.topic, "Câmbio");
    assert.equal(parsed[0]?.source, "InfoMoney");
    assert.notEqual(parsed[0]?.id, parsed[1]?.id);

    globalThis.fetch = (async () => {
      throw new Error("RSS offline");
    }) as typeof fetch;

    const failed = await fetchMarketNews(new Date("2026-11-29T18:00:00.000Z"));
    assert.equal(failed.source, "unavailable");
    assert.equal(failed.status, "error");
    assert.equal(failed.items.length, 0);
  });
});
